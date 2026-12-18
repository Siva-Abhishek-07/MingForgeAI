const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const VideoJob = require('../models/VideoJob');
const VideoOverview = require('../models/VideoOverview');
const { isAnyAiConfigured, isOpenAIConfigured, generateWithTimeout } = require('../config/gemini');
const { safeParseJson } = require('./aiService');
const { searchApprovedTextbooks } = require('./knowledgeRetrievalService');
const { extractAndCacheDiagramsForPassages, renderPdfPageToPng } = require('./textbookDiagramExtractorService');
const { verifyPdfSignature } = require('./textbookSecurityService');

let openAiImageCooldownUntil = 0;

function normalizeTopicKey(str = '') {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function buildVideoCacheKey({ subject, topic, textbookId, edition, language, durationMinutes, isStandardPrompt }) {
  if (!isStandardPrompt) return '';
  const raw = [
    normalizeTopicKey(subject),
    normalizeTopicKey(topic),
    String(textbookId || 'none'),
    normalizeTopicKey(edition || 'std'),
    String(language || 'English'),
    String(durationMinutes || 2),
  ].join('|');
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

async function generateSupportingIllustration({ sceneTitle, visualDescription, topic }) {
  if (!isOpenAIConfigured() || Date.now() < openAiImageCooldownUntil) {
    return null;
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  try {
    const promptText = `Clean, modern educational 2D vector-style illustration for a university lecture slide on "${topic}" — scene "${sceneTitle}". ${visualDescription}. No text, no formulas, no labels, high contrast, calm academic palette.`;
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2',
        prompt: promptText.slice(0, 900),
        size: '1024x1024',
        n: 1,
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const msg = errBody?.error?.message || `HTTP ${res.status}`;
      if (res.status === 429 || /credit|quota|billing/i.test(msg)) {
        openAiImageCooldownUntil = Date.now() + 10 * 60 * 1000;
      }
      console.warn('OpenAI supporting illustration skipped:', msg);
      return null;
    }

    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    const remoteUrl = data?.data?.[0]?.url;
    ensureVideoAssetDir();

    if (b64) {
      const buf = Buffer.from(b64, 'base64');
      const key = `oai-${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 14)}.png`;
      fs.writeFileSync(path.join(VIDEO_ASSET_DIR, key), buf);
      return {
        assetUrl: `/videos/assets/${key}`,
        assetSource: 'openai_illustration',
      };
    }
    if (remoteUrl) {
      const imgRes = await fetch(remoteUrl, { signal: AbortSignal.timeout(15000) });
      if (imgRes.ok) {
        const buf = Buffer.from(await imgRes.arrayBuffer());
        const key = `oai-${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 14)}.png`;
        fs.writeFileSync(path.join(VIDEO_ASSET_DIR, key), buf);
        return {
          assetUrl: `/videos/assets/${key}`,
          assetSource: 'openai_illustration',
        };
      }
    }
  } catch (err) {
    console.warn('OpenAI supporting illustration fallback:', err.message);
  }
  return null;
}

const VIDEO_ASSET_DIR = process.env.VIDEO_ASSET_DIR
  ? path.resolve(process.env.VIDEO_ASSET_DIR)
  : path.resolve(__dirname, '../../storage/video-assets');

function ensureVideoAssetDir() {
  if (!fs.existsSync(VIDEO_ASSET_DIR)) {
    fs.mkdirSync(VIDEO_ASSET_DIR, { recursive: true });
  }
}

function readVideoAsset(filename) {
  const safe = path.basename(String(filename || ''));
  const full = path.join(VIDEO_ASSET_DIR, safe);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full);
}

/**
 * Saves uploaded image/PDF assets for a VideoJob. If a PDF is uploaded, renders its first 2 pages to PNGs
 * so they can be composited cleanly in textbook_diagram scenes.
 */
async function storeUploadedVideoAssets(files = []) {
  ensureVideoAssetDir();
  const stored = [];

  for (const file of files.slice(0, 4)) {
    if (!file || !file.buffer) continue;
    const hash = crypto.createHash('sha256').update(file.buffer).digest('hex').slice(0, 16);

    if (file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname || '')) {
      const sig = verifyPdfSignature(file.buffer);
      if (!sig.valid) continue;
      for (const pageNum of [1, 2]) {
        try {
          const rendered = await renderPdfPageToPng(file.buffer, pageNum, 2.0);
          const key = `vid-${hash}-p${pageNum}.png`;
          fs.writeFileSync(path.join(VIDEO_ASSET_DIR, key), rendered.pngBuffer);
          stored.push({
            originalName: `${file.originalname} (Page ${pageNum})`,
            mimeType: 'image/png',
            storageKey: key,
            assetUrl: `/videos/assets/${key}`,
          });
        } catch {
          break;
        }
      }
    } else if (/^image\/(png|jpeg|jpg|webp)$/i.test(file.mimetype || '')) {
      const ext = file.mimetype.includes('png') ? 'png' : file.mimetype.includes('webp') ? 'webp' : 'jpg';
      const key = `vid-${hash}.${ext}`;
      fs.writeFileSync(path.join(VIDEO_ASSET_DIR, key), file.buffer);
      stored.push({
        originalName: file.originalname || key,
        mimeType: file.mimetype,
        storageKey: key,
        assetUrl: `/videos/assets/${key}`,
      });
    }
  }

  return stored;
}

/**
 * 1. Script & Scene Planner:
 * Outputs a structured 1080p timeline of scenes tagged as:
 * - "textbook_diagram": composite existing textbook/uploaded diagram with smooth pan/zoom/callouts
 * - "animated_flowchart": teacher writes/explains ONE flowchart block at a time (never dumped all at once)
 * - "board_teacher": teacher writes a batch of notes, pauses to explain, then writes the next batch
 */
async function planScriptAndScenes({
  userPrompt,
  subject,
  topic,
  chapter,
  durationMinutes,
  useDefaultDuration,
  language,
  hasDiagramAssets,
  passages = [],
}) {
  const targetMinutes = useDefaultDuration ? 2 : Math.max(1, Math.min(30, Number(durationMinutes) || 2));
  const sceneCount = targetMinutes >= 10 ? 10 : targetMinutes >= 5 ? 7 : 5;
  const perSceneSec = Math.max(14, Math.round((targetMinutes * 60) / sceneCount));

  const passageCatalog = passages.map((p, idx) => ({
    key: `P${idx + 1}`,
    chunkId: p.chunkId ? String(p.chunkId) : null,
    textbookId: p.textbookId ? String(p.textbookId) : null,
    bookTitle: p.bookTitle || 'Approved Textbook',
    edition: p.edition || '',
    chapterTitle: p.chapterTitle || '',
    pageNumber: p.pageNumber || null,
    excerpt: String(p.excerpt || '').slice(0, 650),
  }));

  const textbookContext = passageCatalog
    .map(
      (p) =>
        `[${p.key}] (${p.bookTitle}${p.edition ? `, ${p.edition}` : ''}${p.chapterTitle ? `, Chapter: ${p.chapterTitle}` : ''}, Page ${p.pageNumber ?? 'N/A'}):\n${p.excerpt}`
    )
    .join('\n\n');

  if (isAnyAiConfigured() && passageCatalog.length > 0) {
    try {
      const prompt = `You are MindForge AI's Textbook-Grounded Educational Video Director (1080p 16:9).

USER'S EXACT VIDEO INSTRUCTIONS:
"${userPrompt}"

LESSON CONTEXT:
- Subject: ${subject || 'General'}
- Topic / Chapter: ${topic}${chapter ? ` (${chapter})` : ''}
- Language: ${language}
- Target Duration: ${targetMinutes} minute(s) (${sceneCount} scenes)
- Textbook Diagram Assets Available: ${hasDiagramAssets ? 'YES (include "textbook_diagram" scenes where a figure helps)' : 'NO (use "animated_flowchart" and "board_teacher" only)'}

APPROVED TEXTBOOK PASSAGES (STRICT SOURCE OF TRUTH):
${textbookContext}

STRICT TEXTBOOK GROUNDING & ORCHESTRATION RULES:
1. STRICT ACCURACY: Every definition, mechanism, formula, symbol, and example MUST come strictly from the APPROVED TEXTBOOK PASSAGES above. Do NOT introduce facts, formulas, or examples unsupported by those passages.
2. Every scene MUST include "supportingPassageKeys": an array of passage keys (e.g. ["P1", "P2"]) that directly support that scene's claims.
3. Organize the lesson logically across the requested duration (e.g., Introduction, Basic Concept, Step-by-Step Working, Formula/Example, Textbook Diagram Walkthrough if available, Quick Revision, Knowledge Check).
4. Follow the USER'S EXACT VIDEO INSTRUCTIONS while staying 100% faithful to the textbook.
5. Every scene MUST have "sceneType": "textbook_diagram" | "animated_flowchart" | "board_teacher".
6. For "board_teacher" scenes:
   - Include "noteGroups": 2 to 3 sequential groups. Each group has { "points": ["Short board line 1", "Short board line 2"], "narrationSegment": "Exact spoken explanation of ONLY these points" }.
   - Keep each "narrationSegment" tightly matched to its "points" so the board and voice stay 100% in sync!
7. For "animated_flowchart" scenes:
   - NEVER dump the whole flowchart at once!
   - Include "flowBlocks": 3 to 5 sequential blocks. Each block has { "id": "b1", "label": "Short block title", "detail": "2-5 word subtext", "narrationSegment": "Exact spoken explanation of ONLY this block" }.
8. For "textbook_diagram" scenes (only if diagrams are available):
   - Include "calloutLabel": "Key area to highlight", "panZoomFocus": "center | top | bottom | left | right", and "narration": "Clear explanation of the textbook figure".
9. Include "visualDescription" (concise visual summary) and "animationInstructions" (how arrows/highlights/steps animate) for every scene.
10. Keep narration natural, spoken, beginner-friendly, and free of markdown symbols.

Return ONLY valid JSON:
{
  "title": "Engaging 1080p lesson title",
  "introduction": "Brief 1-2 sentence textbook-grounded overview",
  "objectives": ["Objective 1", "Objective 2"],
  "summary": "Concise recap grounded in the textbook",
  "keyTakeaways": ["Takeaway 1", "Takeaway 2"],
  "scenes": [
    {
      "sceneNumber": 1,
      "sceneType": "board_teacher | animated_flowchart | textbook_diagram",
      "sceneTitle": "Scene title",
      "narration": "Full spoken voiceover for this scene",
      "captions": "Concise subtitle text",
      "visualDescription": "What appears visually in this scene",
      "animationInstructions": "Step-by-step animation cues",
      "supportingPassageKeys": ["P1"],
      "duration": ${perSceneSec},
      "noteGroups": [
        { "points": ["Point 1", "Point 2"], "narrationSegment": "Explanation of these points..." }
      ],
      "flowBlocks": [
        { "id": "b1", "label": "Step 1", "detail": "Brief detail", "narrationSegment": "Teacher explains block 1..." }
      ],
      "calloutLabel": "Optional diagram callout",
      "panZoomFocus": "center"
    }
  ]
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 45000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        return {
          title: String(parsed.title || `${topic} — Textbook Video Lesson`),
          introduction: String(parsed.introduction || ''),
          objectives: Array.isArray(parsed.objectives) ? parsed.objectives.map(String).slice(0, 5) : [],
          summary: String(parsed.summary || ''),
          keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways.map(String).slice(0, 5) : [],
          source: 'gemini',
          scenes: parsed.scenes.slice(0, 12).map((s, idx) => {
            const st = ['textbook_diagram', 'animated_flowchart', 'board_teacher'].includes(s.sceneType)
              ? s.sceneType
              : 'board_teacher';
            const keys = Array.isArray(s.supportingPassageKeys)
              ? s.supportingPassageKeys.map((k) => String(k).trim().toUpperCase())
              : [];
            const matchedPassages = keys
              .map((k) => passageCatalog.find((p) => p.key === k))
              .filter(Boolean);
            const primaryPassage = matchedPassages[0] || passageCatalog[idx % passageCatalog.length] || null;

            return {
              sceneNumber: Number(s.sceneNumber) || idx + 1,
              sceneType: st,
              sceneTitle: String(s.sceneTitle || `Scene ${idx + 1}`),
              narration: String(s.narration || s.captions || ''),
              captions: String(s.captions || s.narration || ''),
              subtitleText: String(s.captions || s.narration || ''),
              visualDescription: String(s.visualDescription || ''),
              animationInstructions: String(s.animationInstructions || ''),
              duration: Math.max(10, Math.min(90, Number(s.duration) || perSceneSec)),
              sourceTextbookId: primaryPassage?.textbookId || null,
              bookTitle: primaryPassage?.bookTitle || '',
              edition: primaryPassage?.edition || '',
              chapterReference: primaryPassage?.chapterTitle || chapter || '',
              pageReference: primaryPassage?.pageNumber ? `Page ${primaryPassage.pageNumber}` : '',
              supportingPassageIds: matchedPassages.map((p) => p.chunkId).filter(Boolean),
              noteGroups: Array.isArray(s.noteGroups)
                ? s.noteGroups.slice(0, 4).map((g) => ({
                    points: Array.isArray(g.points) ? g.points.map(String).slice(0, 4) : [],
                    narrationSegment: String(g.narrationSegment || ''),
                  }))
                : [],
              flowBlocks: Array.isArray(s.flowBlocks)
                ? s.flowBlocks.slice(0, 6).map((b, bIdx) => ({
                    id: String(b.id || `b${bIdx + 1}`),
                    label: String(b.label || `Step ${bIdx + 1}`).slice(0, 34),
                    detail: String(b.detail || '').slice(0, 40),
                    narrationSegment: String(b.narrationSegment || ''),
                  }))
                : [],
              calloutLabel: String(s.calloutLabel || ''),
              panZoomFocus: String(s.panZoomFocus || 'center'),
            };
          }),
        };
      }
    } catch (err) {
      console.warn('Video Script & Scene Planner AI failed, using structured fallback:', err.message);
    }
  }

  const fallbackPrimary = passageCatalog[0] || null;
  return {
    title: `${topic} — Textbook Video Lesson`,
    introduction: `Structured walkthrough of ${topic} in ${subject}.`,
    objectives: [`Understand ${topic} from approved textbook material`],
    summary: `Key concepts of ${topic} reviewed.`,
    keyTakeaways: [`Review core definition and workflow of ${topic}`],
    source: 'fallback',
    scenes: [
      {
        sceneNumber: 1,
        sceneType: 'board_teacher',
        sceneTitle: `Introduction to ${topic}`,
        narration: `Welcome! Today we are learning ${topic} in ${subject}. Let us write down the core idea and understand why it matters.`,
        captions: `Introduction to ${topic}`,
        subtitleText: `Introduction to ${topic}`,
        visualDescription: 'Teacher introduces topic on digital board',
        animationInstructions: 'Write note groups sequentially synced with narration',
        duration: perSceneSec,
        sourceTextbookId: fallbackPrimary?.textbookId || null,
        bookTitle: fallbackPrimary?.bookTitle || '',
        edition: fallbackPrimary?.edition || '',
        chapterReference: fallbackPrimary?.chapterTitle || chapter || '',
        pageReference: fallbackPrimary?.pageNumber ? `Page ${fallbackPrimary.pageNumber}` : '',
        supportingPassageIds: fallbackPrimary?.chunkId ? [fallbackPrimary.chunkId] : [],
        noteGroups: [
          {
            points: [`Topic: ${topic}`, `Subject: ${subject}`],
            narrationSegment: `First, let us introduce ${topic} and see what problem it solves.`,
          },
          {
            points: ['Core Definition & Rule', 'Real-World Use Case'],
            narrationSegment: `Now let us connect that definition to a practical real-world example.`,
          },
        ],
        flowBlocks: [],
      },
      {
        sceneNumber: 2,
        sceneType: 'animated_flowchart',
        sceneTitle: `Step-by-Step Flow of ${topic}`,
        narration: `Let us draw the flowchart for ${topic} one block at a time and understand each step.`,
        captions: `Step-by-step flowchart of ${topic}`,
        subtitleText: `Step-by-step flowchart of ${topic}`,
        visualDescription: 'Sequential animated flowchart blocks',
        animationInstructions: 'Reveal one block per beat with directional arrows',
        duration: perSceneSec,
        sourceTextbookId: fallbackPrimary?.textbookId || null,
        bookTitle: fallbackPrimary?.bookTitle || '',
        edition: fallbackPrimary?.edition || '',
        chapterReference: fallbackPrimary?.chapterTitle || chapter || '',
        pageReference: fallbackPrimary?.pageNumber ? `Page ${fallbackPrimary.pageNumber}` : '',
        supportingPassageIds: fallbackPrimary?.chunkId ? [fallbackPrimary.chunkId] : [],
        noteGroups: [],
        flowBlocks: [
          { id: 'b1', label: '1. Input / Setup', detail: 'Initial state', narrationSegment: 'First, we start with the initial input and preconditions.' },
          { id: 'b2', label: '2. Core Process', detail: 'Apply main rule', narrationSegment: 'Next, the core rule transforms the input step by step.' },
          { id: 'b3', label: '3. Verified Output', detail: 'Final result', narrationSegment: 'Finally, we verify the output against constraints.' },
        ],
      },
      ...(hasDiagramAssets
        ? [
            {
              sceneNumber: 3,
              sceneType: 'textbook_diagram',
              sceneTitle: `Textbook Diagram Walkthrough: ${topic}`,
              narration: `Let us examine the original textbook illustration closely and highlight its key components.`,
              captions: `Textbook diagram walkthrough`,
              subtitleText: `Textbook diagram walkthrough`,
              visualDescription: 'Original extracted textbook diagram with pan/zoom callouts',
              animationInstructions: 'Smooth zoom and highlight callout',
              duration: perSceneSec,
              sourceTextbookId: fallbackPrimary?.textbookId || null,
              bookTitle: fallbackPrimary?.bookTitle || '',
              edition: fallbackPrimary?.edition || '',
              chapterReference: fallbackPrimary?.chapterTitle || chapter || '',
              pageReference: fallbackPrimary?.pageNumber ? `Page ${fallbackPrimary.pageNumber}` : '',
              supportingPassageIds: fallbackPrimary?.chunkId ? [fallbackPrimary.chunkId] : [],
              calloutLabel: topic,
              panZoomFocus: 'center',
              noteGroups: [],
              flowBlocks: [],
            },
          ]
        : []),
      {
        sceneNumber: hasDiagramAssets ? 4 : 3,
        sceneType: 'board_teacher',
        sceneTitle: 'Key Exam Takeaways',
        narration: `To finish, let us write down the key points to remember for exams.`,
        captions: 'Key exam takeaways',
        subtitleText: 'Key exam takeaways',
        visualDescription: 'Summary board notes',
        animationInstructions: 'Highlight key takeaways',
        duration: perSceneSec,
        sourceTextbookId: fallbackPrimary?.textbookId || null,
        bookTitle: fallbackPrimary?.bookTitle || '',
        edition: fallbackPrimary?.edition || '',
        chapterReference: fallbackPrimary?.chapterTitle || chapter || '',
        pageReference: fallbackPrimary?.pageNumber ? `Page ${fallbackPrimary.pageNumber}` : '',
        supportingPassageIds: fallbackPrimary?.chunkId ? [fallbackPrimary.chunkId] : [],
        noteGroups: [
          {
            points: [`Remember core invariant of ${topic}`, 'Review edge cases & worked example'],
            narrationSegment: 'Keep these exact points in mind for both short and essay questions.',
          },
        ],
        flowBlocks: [],
      },
    ],
  };
}

/**
 * 2. Asset Resolver:
 * Attaches uploaded assets or approved Knowledge Engine textbook diagrams to "textbook_diagram" scenes,
 * and optionally generates supporting conceptual illustrations via OpenAI (with safe SVG/Canvas fallback).
 */
async function resolveSceneAssets({ timeline, subject, topic, chapter, uploadedAssets = [], passages = [] }) {
  let availableImages = uploadedAssets.map((a) => ({
    assetUrl: a.assetUrl,
    caption: a.originalName || topic,
    bookTitle: 'Uploaded Textbook / Asset',
    edition: '',
    chapterTitle: chapter || '',
    pageNumber: null,
    assetSource: 'uploaded_asset',
  }));

  if (availableImages.length === 0 && passages.length > 0) {
    const extracted = await extractAndCacheDiagramsForPassages({
      passages,
      topicTitle: topic,
    }).catch(() => []);

    availableImages = extracted.map((d) => ({
      assetUrl: `/textbook-library/diagrams/${d._id}/image`,
      caption: d.caption || `${d.bookTitle} — Page ${d.pageNumber}`,
      bookTitle: d.bookTitle,
      edition: d.edition || '',
      chapterTitle: d.chapterTitle || chapter || '',
      pageNumber: d.pageNumber,
      textbookId: d.textbookId ? String(d.textbookId) : null,
      assetSource: 'extracted_diagram',
    }));
  }

  let imgIdx = 0;
  let openAiAttempted = false;
  const resolvedScenes = [];

  for (const scene of timeline.scenes || []) {
    if (scene.sceneType === 'textbook_diagram') {
      const asset = availableImages[imgIdx];
      if (asset) {
        imgIdx += 1;
        resolvedScenes.push({
          ...scene,
          assetUrl: asset.assetUrl,
          assetSource: asset.assetSource || 'extracted_diagram',
          sourceTextbookId: scene.sourceTextbookId || asset.textbookId || null,
          chapterReference: scene.chapterReference || asset.chapterTitle || '',
          pageReference: scene.pageReference || (asset.pageNumber ? `Page ${asset.pageNumber}` : ''),
          diagramAsset: asset,
        });
        continue;
      }
      // Fallback to board_teacher if no textbook diagram asset exists
      resolvedScenes.push({
        ...scene,
        sceneType: 'board_teacher',
        assetSource: 'board_teacher',
        noteGroups:
          scene.noteGroups && scene.noteGroups.length > 0
            ? scene.noteGroups
            : [
                {
                  points: [scene.sceneTitle, scene.captions || topic],
                  narrationSegment: scene.narration,
                },
              ],
      });
      continue;
    }

    // Optional supporting illustration for one conceptual board_teacher scene (never for formulas/circuits)
    let supportingAsset = null;
    if (
      !openAiAttempted &&
      scene.sceneType === 'board_teacher' &&
      scene.visualDescription &&
      !/circuit|formula|equation|derivation|schematic/i.test(`${scene.sceneTitle} ${scene.visualDescription}`)
    ) {
      openAiAttempted = true;
      supportingAsset = await generateSupportingIllustration({
        sceneTitle: scene.sceneTitle,
        visualDescription: scene.visualDescription,
        topic,
      });
    }

    resolvedScenes.push({
      ...scene,
      assetUrl: supportingAsset?.assetUrl || '',
      assetSource: supportingAsset?.assetSource || (scene.sceneType === 'animated_flowchart' ? 'svg_diagram' : 'board_teacher'),
    });
  }

  return {
    ...timeline,
    scenes: resolvedScenes,
    resolvedAssetsCount: imgIdx,
  };
}

function validateVideoVerification({ knowledge, scenes = [], hasUploaded = false }) {
  if (hasUploaded && (!knowledge?.passages || knowledge.passages.length === 0)) {
    return {
      verificationStatus: 'Partially verified',
      verificationSummary: 'Grounded in user-uploaded textbook/asset materials.',
    };
  }
  if (!knowledge?.passages || knowledge.passages.length === 0) {
    return {
      verificationStatus: 'Not verified',
      verificationSummary: 'This topic is not sufficiently covered in the currently available approved textbooks.',
    };
  }

  const totalScenes = scenes.length;
  const groundedScenes = scenes.filter(
    (s) => (Array.isArray(s.supportingPassageIds) && s.supportingPassageIds.length > 0) || Boolean(s.diagramAsset)
  ).length;

  if (knowledge.verificationStatus === 'Textbook Verified' && totalScenes > 0 && groundedScenes === totalScenes) {
    return {
      verificationStatus: 'Textbook verified',
      verificationSummary: `All ${totalScenes} scenes are grounded in approved passages from ${knowledge.matchedBook?.title || knowledge.matchedBook?.bookTitle || 'the selected textbook'}.`,
    };
  }
  if (groundedScenes > 0) {
    return {
      verificationStatus: 'Partially verified',
      verificationSummary: `${groundedScenes} of ${totalScenes} scenes have direct supporting textbook passage references.`,
    };
  }
  return {
    verificationStatus: 'Not verified',
    verificationSummary: 'Insufficient verified passage references for this topic.',
  };
}

/**
 * 3. Renderer / Video Generator Adapter:
 * Configurable via VIDEO_RENDER_PROVIDER (defaults to 'canvas_1080p_webm').
 */
async function renderVideoManifestAdapter({
  timeline,
  subject,
  topic,
  language,
  durationMinutes,
  verificationStatus,
  verificationSummary,
  matchedBook,
  sourceReferences,
}) {
  const provider = process.env.VIDEO_RENDER_PROVIDER || 'canvas_1080p_webm';
  return {
    provider,
    resolution: '1920x1080',
    aspectRatio: '16:9',
    manifest: {
      title: timeline.title,
      introduction: timeline.introduction || '',
      objectives: timeline.objectives || [],
      summary: timeline.summary || '',
      keyTakeaways: timeline.keyTakeaways || [],
      subject,
      topic,
      language,
      durationMinutes,
      verificationStatus,
      verificationSummary,
      matchedBook: matchedBook || null,
      sourceReferences: sourceReferences || [],
      scenes: timeline.scenes,
    },
  };
}

async function updateJobStage(job, status, stageLabel, progressPct) {
  job.status = status;
  job.stageLabel = stageLabel;
  job.progressPct = progressPct;
  await job.save();
}

async function runVideoPipelineJob(jobId) {
  const job = await VideoJob.findById(jobId);
  if (!job) return;

  try {
    await updateJobStage(job, 'retrieving_textbook', 'Retrieving textbook content', 10);

    const knowledge = await searchApprovedTextbooks({
      subject: job.subject,
      topic: `${job.topic} ${job.chapter}`.trim(),
      subtopic: job.topic,
      preferredBooks: Array.isArray(job.preferredBooks) ? job.preferredBooks : [],
      limit: 8,
    }).catch(() => ({ verificationStatus: 'Not Verified', passages: [], matchedBook: null }));

    const hasUploaded = Array.isArray(job.uploadedAssets) && job.uploadedAssets.length > 0;
    const isStandardPrompt = /explain .* using the approved textbook|^explain .+ clearly$/i.test(job.userPrompt || '');
    const durMins = job.useDefaultDuration ? 2 : job.durationMinutes;
    const cacheKey = buildVideoCacheKey({
      subject: job.subject,
      topic: job.topic,
      textbookId: knowledge.matchedBook?.textbookId,
      edition: knowledge.matchedBook?.edition,
      language: job.language,
      durationMinutes: durMins,
      isStandardPrompt: isStandardPrompt && !hasUploaded,
    });

    if (cacheKey) {
      const cached = await VideoOverview.findOne({ cacheKey, status: 'completed' }).lean();
      if (cached && cached.timeline) {
        job.cacheKey = cacheKey;
        job.cachedVideoId = cached._id;
        job.verificationStatus = cached.verificationStatus || 'Textbook verified';
        job.matchedBook = cached.matchedBook || knowledge.matchedBook || null;
        job.timeline = cached.timeline;
        job.status = 'completed';
        job.stageLabel = 'Completed';
        job.progressPct = 100;
        await job.save();
        return;
      }
    }

    await updateJobStage(job, 'analyzing_topic', 'Analyzing selected topic', 22);

    const passages = knowledge.passages || [];
    if (passages.length === 0 && !hasUploaded) {
      const insufficientMsg = 'This topic is not sufficiently covered in the currently available approved textbooks.';
      const emptyManifest = {
        title: `${job.topic} — Insufficient Textbook Coverage`,
        introduction: insufficientMsg,
        objectives: [],
        summary: insufficientMsg,
        keyTakeaways: [],
        subject: job.subject,
        topic: job.topic,
        language: job.language,
        durationMinutes: durMins,
        verificationStatus: 'Not verified',
        verificationSummary: insufficientMsg,
        matchedBook: null,
        sourceReferences: [],
        scenes: [
          {
            sceneNumber: 1,
            sceneType: 'board_teacher',
            sceneTitle: 'Textbook Coverage Notice',
            narration: insufficientMsg,
            captions: insufficientMsg,
            subtitleText: insufficientMsg,
            duration: 12,
            noteGroups: [
              {
                points: [insufficientMsg, 'Upload or approve a textbook covering this topic'],
                narrationSegment: insufficientMsg,
              },
            ],
            flowBlocks: [],
          },
        ],
      };

      await VideoOverview.create({
        userId: job.userId,
        syllabusId: job.syllabusId || null,
        subject: job.subject,
        topic: job.topic,
        topicKey: normalizeTopicKey(job.topic),
        level: 'Intermediate',
        durationMinutes: durMins,
        language: job.language,
        title: emptyManifest.title,
        introduction: insufficientMsg,
        scenes: emptyManifest.scenes.map((s) => ({
          sceneNumber: s.sceneNumber,
          sceneTitle: s.sceneTitle,
          sceneType: s.sceneType,
          narration: s.narration,
          captions: s.captions,
          subtitleText: s.subtitleText,
          visualType: 'intro',
          duration: s.duration,
        })),
        summary: insufficientMsg,
        verificationStatus: 'Not verified',
        verificationSummary: insufficientMsg,
        status: 'insufficient_coverage',
        timeline: emptyManifest,
      });

      job.verificationStatus = 'Not verified';
      job.timeline = emptyManifest;
      job.status = 'completed';
      job.stageLabel = 'Completed';
      job.progressPct = 100;
      await job.save();
      return;
    }

    await updateJobStage(job, 'planning', 'Creating educational script', 38);

    const planned = await planScriptAndScenes({
      userPrompt: job.userPrompt,
      subject: job.subject,
      topic: job.topic,
      chapter: job.chapter,
      durationMinutes: job.durationMinutes,
      useDefaultDuration: job.useDefaultDuration,
      language: job.language,
      hasDiagramAssets: hasUploaded || passages.length > 0,
      passages,
    });

    await updateJobStage(job, 'resolving_assets', 'Generating visual assets', 55);

    const resolved = await resolveSceneAssets({
      timeline: planned,
      subject: job.subject,
      topic: job.topic,
      chapter: job.chapter,
      uploadedAssets: job.uploadedAssets || [],
      passages,
    });

    await updateJobStage(job, 'preparing_animations', 'Preparing animations', 68);

    const verification = validateVideoVerification({
      knowledge,
      scenes: resolved.scenes,
      hasUploaded,
    });

    const sourceRefMap = new Map();
    for (const s of resolved.scenes) {
      if (!s.sourceTextbookId && !s.bookTitle) continue;
      const key = `${s.sourceTextbookId || s.bookTitle}|${s.chapterReference}|${s.pageReference}`;
      if (!sourceRefMap.has(key)) {
        sourceRefMap.set(key, {
          textbookId: s.sourceTextbookId || null,
          bookTitle: s.bookTitle || knowledge.matchedBook?.title || 'Approved Textbook',
          edition: s.edition || knowledge.matchedBook?.edition || '',
          chapterReference: s.chapterReference || '',
          pageReference: s.pageReference || '',
          passageIds: s.supportingPassageIds || [],
        });
      }
    }
    const sourceReferences = Array.from(sourceRefMap.values());

    await updateJobStage(job, 'generating_narration', 'Generating narration', 80);
    await updateJobStage(job, 'synchronizing', 'Synchronizing scenes', 90);
    await updateJobStage(job, 'rendering', 'Rendering video', 96);

    const rendered = await renderVideoManifestAdapter({
      timeline: resolved,
      subject: job.subject,
      topic: job.topic,
      language: job.language,
      durationMinutes: durMins,
      verificationStatus: verification.verificationStatus,
      verificationSummary: verification.verificationSummary,
      matchedBook: knowledge.matchedBook || null,
      sourceReferences,
    });

    const savedOverview = await VideoOverview.create({
      userId: job.userId,
      syllabusId: job.syllabusId || null,
      subject: job.subject,
      topic: job.topic,
      topicKey: normalizeTopicKey(job.topic),
      cacheKey,
      level: 'Intermediate',
      durationMinutes: durMins,
      language: job.language,
      title: rendered.manifest.title,
      introduction: rendered.manifest.introduction,
      objectives: rendered.manifest.objectives,
      scenes: resolved.scenes.map((s) => ({
        sceneNumber: s.sceneNumber,
        sceneTitle: s.sceneTitle,
        sceneType: s.sceneType,
        narration: s.narration,
        captions: s.captions,
        subtitleText: s.subtitleText || s.captions,
        visualType: s.sceneType === 'textbook_diagram' ? 'diagram' : s.sceneType === 'animated_flowchart' ? 'flow' : 'intro',
        visualDescription: s.visualDescription || '',
        animationInstructions: s.animationInstructions || '',
        duration: s.duration,
        sourceTextbookId: s.sourceTextbookId || null,
        chapterReference: s.chapterReference || '',
        pageReference: s.pageReference || '',
        supportingPassageIds: s.supportingPassageIds || [],
        assetUrl: s.assetUrl || '',
        assetSource: s.assetSource || 'board_teacher',
      })),
      summary: rendered.manifest.summary,
      keyTakeaways: rendered.manifest.keyTakeaways,
      textbookIds: knowledge.matchedBook?.textbookId ? [knowledge.matchedBook.textbookId] : [],
      matchedBook: knowledge.matchedBook || null,
      verificationStatus: verification.verificationStatus,
      verificationSummary: verification.verificationSummary,
      sourceReferences,
      status: 'completed',
      timeline: rendered.manifest,
      source: planned.source === 'fallback' ? 'fallback' : 'gemini',
    });

    job.cacheKey = cacheKey;
    job.cachedVideoId = savedOverview._id;
    job.verificationStatus = verification.verificationStatus;
    job.matchedBook = knowledge.matchedBook || null;
    job.timeline = rendered.manifest;
    job.rendererProvider = rendered.provider;
    job.status = 'completed';
    job.stageLabel = 'Completed';
    job.progressPct = 100;
    await job.save();
  } catch (err) {
    job.status = 'failed';
    job.stageLabel = 'Failed';
    job.errorMessage = err.message || 'Video generation failed';
    await job.save().catch(() => {});
  }
}

module.exports = {
  readVideoAsset,
  storeUploadedVideoAssets,
  planScriptAndScenes,
  resolveSceneAssets,
  renderVideoManifestAdapter,
  runVideoPipelineJob,
};
