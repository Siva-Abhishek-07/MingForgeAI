const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const VideoJob = require('../models/VideoJob');
const { isAnyAiConfigured, generateWithTimeout } = require('../config/gemini');
const { safeParseJson } = require('./aiService');
const { searchApprovedTextbooks } = require('./knowledgeRetrievalService');
const { extractAndCacheDiagramsForPassages, renderPdfPageToPng } = require('./textbookDiagramExtractorService');
const { verifyPdfSignature } = require('./textbookSecurityService');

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
  textbookContext = '',
}) {
  const targetMinutes = useDefaultDuration ? 2 : Math.max(1, Math.min(30, Number(durationMinutes) || 2));
  const sceneCount = targetMinutes >= 10 ? 10 : targetMinutes >= 5 ? 7 : 5;
  const perSceneSec = Math.max(14, Math.round((targetMinutes * 60) / sceneCount));

  if (isAnyAiConfigured()) {
    try {
      const prompt = `You are MindForge AI's Educational Video Director & Script Planner (1080p 16:9).

USER'S EXACT VIDEO INSTRUCTIONS (HIGHEST PRIORITY — FOLLOW THESE FAITHFULLY):
"${userPrompt}"

LESSON CONTEXT:
- Subject: ${subject || 'General'}
- Topic / Chapter: ${topic}${chapter ? ` (${chapter})` : ''}
- Language: ${language}
- Target Duration: ${targetMinutes} minute(s) (${sceneCount} scenes)
- Textbook Diagram Assets Available: ${hasDiagramAssets ? 'YES (include "textbook_diagram" scenes if helpful or requested)' : 'NO (use "animated_flowchart" and "board_teacher" only)'}
${textbookContext ? `\nAPPROVED TEXTBOOK PASSAGES:\n${textbookContext}` : ''}

STRICT ORCHESTRATION RULES:
1. Follow the USER'S EXACT VIDEO INSTRUCTIONS above above all else:
   - If the user asks for a specific teaching style, analogy, story, comparison, numerical problem, or step-by-step focus, make EVERY scene directly fulfill that request!
   - If the user asks for a flowchart/workflow, use "animated_flowchart" scenes.
   - If the user asks for board notes/derivation/theory explanation, use "board_teacher" scenes.
2. Every scene MUST have "sceneType": "textbook_diagram" | "animated_flowchart" | "board_teacher".
3. For "board_teacher" scenes:
   - Include "noteGroups": 2 to 3 sequential groups. Each group has { "points": ["Short board line 1", "Short board line 2"], "narrationSegment": "Exact spoken explanation of ONLY these points" }.
   - Keep each "narrationSegment" tightly matched to its "points" so the board and voice stay 100% in sync!
4. For "animated_flowchart" scenes:
   - NEVER dump the whole flowchart at once!
   - Include "flowBlocks": 3 to 5 sequential blocks. Each block has { "id": "b1", "label": "Short block title", "detail": "2-5 word subtext", "narrationSegment": "Exact spoken explanation of ONLY this block" }.
5. For "textbook_diagram" scenes (only if diagrams are available):
   - Include "calloutLabel": "Key area to highlight", "panZoomFocus": "center | top | bottom | left | right", and "narration": "Clear explanation of the textbook figure".
6. Keep narration natural, spoken, beginner-friendly, and free of markdown symbols.

Return ONLY valid JSON:
{
  "title": "Engaging 1080p lesson title",
  "scenes": [
    {
      "sceneType": "board_teacher | animated_flowchart | textbook_diagram",
      "sceneTitle": "Scene title",
      "narration": "Full spoken voiceover for this scene",
      "captions": "Concise subtitle text",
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
          title: String(parsed.title || `${topic} — HD Video Lesson`),
          scenes: parsed.scenes.slice(0, 12).map((s, idx) => {
            const st = ['textbook_diagram', 'animated_flowchart', 'board_teacher'].includes(s.sceneType)
              ? s.sceneType
              : 'board_teacher';
            return {
              sceneType: st,
              sceneTitle: String(s.sceneTitle || `Scene ${idx + 1}`),
              narration: String(s.narration || s.captions || ''),
              captions: String(s.captions || s.narration || ''),
              duration: Math.max(10, Math.min(90, Number(s.duration) || perSceneSec)),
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

  return {
    title: `${topic} — HD Educational Lesson`,
    scenes: [
      {
        sceneType: 'board_teacher',
        sceneTitle: `Introduction to ${topic}`,
        narration: `Welcome! Today we are learning ${topic} in ${subject}. Let us write down the core idea and understand why it matters.`,
        captions: `Introduction to ${topic}`,
        duration: perSceneSec,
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
        sceneType: 'animated_flowchart',
        sceneTitle: `Step-by-Step Flow of ${topic}`,
        narration: `Let us draw the flowchart for ${topic} one block at a time and understand each step.`,
        captions: `Step-by-step flowchart of ${topic}`,
        duration: perSceneSec,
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
              sceneType: 'textbook_diagram',
              sceneTitle: `Textbook Diagram Walkthrough: ${topic}`,
              narration: `Let us examine the original textbook illustration closely and highlight its key components.`,
              captions: `Textbook diagram walkthrough`,
              duration: perSceneSec,
              calloutLabel: topic,
              panZoomFocus: 'center',
              noteGroups: [],
              flowBlocks: [],
            },
          ]
        : []),
      {
        sceneType: 'board_teacher',
        sceneTitle: 'Key Exam Takeaways',
        narration: `To finish, let us write down the key points to remember for exams.`,
        captions: 'Key exam takeaways',
        duration: perSceneSec,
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
 * Attaches uploaded assets or approved Knowledge Engine textbook diagrams to "textbook_diagram" scenes.
 * Falls back cleanly to "board_teacher" if no diagram asset is available.
 */
async function resolveSceneAssets({ timeline, subject, topic, chapter, uploadedAssets = [] }) {
  let availableImages = uploadedAssets.map((a) => ({
    assetUrl: a.assetUrl,
    caption: a.originalName || topic,
    bookTitle: 'Uploaded Textbook / Asset',
    pageNumber: null,
  }));

  if (availableImages.length === 0) {
    const knowledge = await searchApprovedTextbooks({
      subject,
      topic: `${topic} ${chapter}`.trim(),
      subtopic: topic,
      limit: 4,
    }).catch(() => ({ passages: [] }));

    if (knowledge.passages && knowledge.passages.length > 0) {
      const extracted = await extractAndCacheDiagramsForPassages({
        passages: knowledge.passages,
        topicTitle: topic,
      }).catch(() => []);

      availableImages = extracted.map((d) => ({
        assetUrl: `/textbook-library/diagrams/${d._id}/image`,
        caption: d.caption || `${d.bookTitle} — Page ${d.pageNumber}`,
        bookTitle: d.bookTitle,
        pageNumber: d.pageNumber,
      }));
    }
  }

  let imgIdx = 0;
  const resolvedScenes = (timeline.scenes || []).map((scene) => {
    if (scene.sceneType === 'textbook_diagram') {
      const asset = availableImages[imgIdx];
      if (asset) {
        imgIdx += 1;
        return {
          ...scene,
          diagramAsset: asset,
        };
      }
      // Fallback to board_teacher if no textbook diagram asset exists
      return {
        ...scene,
        sceneType: 'board_teacher',
        noteGroups:
          scene.noteGroups && scene.noteGroups.length > 0
            ? scene.noteGroups
            : [
                {
                  points: [scene.sceneTitle, scene.captions || topic],
                  narrationSegment: scene.narration,
                },
              ],
      };
    }
    return scene;
  });

  return {
    ...timeline,
    scenes: resolvedScenes,
    resolvedAssetsCount: imgIdx,
  };
}

/**
 * 3. Renderer / Video Generator Adapter:
 * Configurable via VIDEO_RENDER_PROVIDER (defaults to 'canvas_1080p_webm').
 */
async function renderVideoManifestAdapter({ timeline, subject, topic, language, durationMinutes }) {
  const provider = process.env.VIDEO_RENDER_PROVIDER || 'canvas_1080p_webm';
  return {
    provider,
    resolution: '1920x1080',
    aspectRatio: '16:9',
    manifest: {
      title: timeline.title,
      subject,
      topic,
      language,
      durationMinutes,
      scenes: timeline.scenes,
    },
  };
}

async function runVideoPipelineJob(jobId) {
  const job = await VideoJob.findById(jobId);
  if (!job) return;

  try {
    job.status = 'planning';
    job.progressPct = 20;
    await job.save();

    const knowledge = await searchApprovedTextbooks({
      subject: job.subject,
      topic: `${job.topic} ${job.chapter}`.trim(),
      subtopic: job.topic,
      limit: 4,
    }).catch(() => ({ passages: [] }));
    const textbookContext = (knowledge.passages || [])
      .map((p) => `[${p.bookTitle}, p.${p.pageNumber}]: ${p.excerpt.slice(0, 350)}`)
      .join('\n');

    const hasUploaded = Array.isArray(job.uploadedAssets) && job.uploadedAssets.length > 0;
    const planned = await planScriptAndScenes({
      userPrompt: job.userPrompt,
      subject: job.subject,
      topic: job.topic,
      chapter: job.chapter,
      durationMinutes: job.durationMinutes,
      useDefaultDuration: job.useDefaultDuration,
      language: job.language,
      hasDiagramAssets: hasUploaded || (knowledge.passages && knowledge.passages.length > 0),
      textbookContext,
    });

    job.status = 'resolving_assets';
    job.progressPct = 55;
    await job.save();

    const resolved = await resolveSceneAssets({
      timeline: planned,
      subject: job.subject,
      topic: job.topic,
      chapter: job.chapter,
      uploadedAssets: job.uploadedAssets || [],
    });

    job.status = 'rendering';
    job.progressPct = 85;
    await job.save();

    const rendered = await renderVideoManifestAdapter({
      timeline: resolved,
      subject: job.subject,
      topic: job.topic,
      language: job.language,
      durationMinutes: job.useDefaultDuration ? 2 : job.durationMinutes,
    });

    job.timeline = rendered.manifest;
    job.rendererProvider = rendered.provider;
    job.status = 'completed';
    job.progressPct = 100;
    await job.save();
  } catch (err) {
    job.status = 'failed';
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
