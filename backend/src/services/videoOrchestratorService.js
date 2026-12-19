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

function buildVideoCacheKey({ subject, topic, userPrompt, textbookId, edition, language, durationMinutes }) {
  const promptHash = crypto
    .createHash('sha256')
    .update(String(userPrompt || '').trim().toLowerCase())
    .digest('hex')
    .slice(0, 12);
  const raw = [
    normalizeTopicKey(subject),
    normalizeTopicKey(topic),
    promptHash,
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
const VALID_ANIMATION_STYLES = [
  'table_transform',
  'array_simulation',
  'magnetic_flux',
  'process_cycle',
  'circuit_flow',
  'formula_derivation',
  'animated_flowchart',
  'textbook_diagram',
  'board_teacher',
];

const VALID_THEMES = ['neso_whiteboard', 'notebook_paper', 'html_stage', 'chalkboard', 'blueprint', 'lab_dark', 'bio_emerald', 'matrix_code', 'clean_studio'];

function detectPresentationMode(userPrompt = '') {
  const txt = String(userPrompt || '');
  if (/\bhand[\s-]*writ(?:ing|ten)\b/i.test(txt)) return 'handwriting';
  if (/\banimation(s|ted)?\b/i.test(txt)) return 'html_animation';
  return 'neso_whiteboard';
}

function buildPromptAwareFallback({ userPrompt, subject, topic, chapter, perSceneSec, hasDiagramAssets, fallbackPrimary }) {
  const text = `${userPrompt} ${topic} ${subject}`.toLowerCase();
  const baseRef = {
    sourceTextbookId: fallbackPrimary?.textbookId || null,
    bookTitle: fallbackPrimary?.bookTitle || '',
    edition: fallbackPrimary?.edition || '',
    chapterReference: fallbackPrimary?.chapterTitle || chapter || '',
    pageReference: fallbackPrimary?.pageNumber ? `Page ${fallbackPrimary.pageNumber}` : '',
    supportingPassageIds: fallbackPrimary?.chunkId ? [fallbackPrimary.chunkId] : [],
  };

  if (/normaliz|1nf|2nf|3nf|bcnf|sql|table|relation|dbms/.test(text)) {
    return {
      title: `${topic} — Step-by-Step Table Transformation`,
      introduction: `Visualizing ${topic} through schema decomposition and dependency analysis.`,
      objectives: [`Identify redundancy in unnormalized tables`, `Decompose tables step by step`],
      summary: `Schema transformed cleanly into normalized relations.`,
      keyTakeaways: [`Eliminate partial and transitive dependencies`],
      source: 'fallback',
      scenes: [
        {
          sceneNumber: 1,
          sceneType: 'board_teacher',
          animationStyle: 'table_transform',
          theme: 'blueprint',
          cameraMotion: 'zoom_in',
          transition: 'slide',
          objective: 'Spot redundancy in the unnormalized table',
          sceneTitle: 'Unnormalized Relation & Redundancy',
          narration: 'First, look at the unnormalized table where repeating groups and duplicate values cause update anomalies.',
          captions: 'Unnormalized table with redundant attributes',
          subtitleText: 'Unnormalized table with redundant attributes',
          visualDescription: 'Database table highlighting duplicate rows and repeating attributes',
          animationInstructions: 'Highlight redundant cells, then split into 1NF/2NF sub-tables',
          duration: perSceneSec,
          ...baseRef,
          visualData: {
            beforeTitle: 'StudentCourse (Unnormalized)',
            beforeHeaders: ['SID', 'Name', 'Course', 'Instructor'],
            beforeRows: [
              ['101', 'Aarav', 'DBMS', 'Dr. Rao'],
              ['101', 'Aarav', 'OS', 'Dr. Sen'],
              ['102', 'Diya', 'DBMS', 'Dr. Rao'],
            ],
            afterTitle: 'Normalized Relations (2NF / 3NF)',
            afterTables: [
              { name: 'Student(SID, Name)', headers: ['SID', 'Name'], rows: [['101', 'Aarav'], ['102', 'Diya']] },
              { name: 'Enrollment(SID, Course)', headers: ['SID', 'Course'], rows: [['101', 'DBMS'], ['101', 'OS'], ['102', 'DBMS']] },
            ],
            steps: [
              { label: '1NF: Atomic Values', narrationSegment: 'Ensure every cell holds a single atomic value.' },
              { label: '2NF/3NF: Split Dependencies', narrationSegment: 'Decompose into separate Student and Enrollment tables to remove redundancy.' },
            ],
          },
          noteGroups: [],
          flowBlocks: [],
        },
        ...(hasDiagramAssets
          ? [{
              sceneNumber: 2,
              sceneType: 'textbook_diagram',
              animationStyle: 'textbook_diagram',
              theme: 'blueprint',
              cameraMotion: 'pulse_focus',
              transition: 'fade',
              objective: 'Inspect textbook schema diagram',
              sceneTitle: `Textbook Figure: ${topic}`,
              narration: 'Let us inspect the original textbook figure and verify the key dependencies.',
              captions: 'Original textbook diagram walkthrough',
              subtitleText: 'Original textbook diagram walkthrough',
              visualDescription: 'Original textbook diagram with callout zoom',
              animationInstructions: 'Pan and zoom into textbook figure',
              duration: perSceneSec,
              ...baseRef,
              calloutLabel: topic,
              panZoomFocus: 'center',
              noteGroups: [],
              flowBlocks: [],
            }]
          : []),
      ],
    };
  }

  if (/transformer|magnetic|flux|coil|induction|emf|ac |motor|generator/.test(text)) {
    return {
      title: `${topic} — Electromagnetic Flux & Induction`,
      introduction: `Animated demonstration of alternating magnetic flux and induced EMF.`,
      objectives: [`Visualize primary AC current`, `Track alternating magnetic flux in core`, `Observe secondary induced EMF`],
      summary: `Time-varying flux links primary and secondary windings via Faraday's Law.`,
      keyTakeaways: [`Vs / Vp = Ns / Np`],
      source: 'fallback',
      scenes: [
        {
          sceneNumber: 1,
          sceneType: 'board_teacher',
          animationStyle: 'magnetic_flux',
          theme: 'lab_dark',
          cameraMotion: 'pulse_focus',
          transition: 'zoom',
          objective: 'Visualize AC excitation and alternating magnetic flux',
          sceneTitle: 'Primary Winding & Alternating Flux',
          narration: 'Alternating current in the primary coil produces a continuously reversing magnetic flux inside the laminated iron core.',
          captions: 'AC current generates time-varying magnetic flux',
          subtitleText: 'AC current generates time-varying magnetic flux',
          visualDescription: 'Laminated iron core with primary/secondary coils, animated flux loops, and AC sine wave',
          animationInstructions: 'Animate sinusoidal wave and pulsing magnetic flux lines through core',
          duration: perSceneSec,
          ...baseRef,
          visualData: {
            primaryTurns: 6,
            secondaryTurns: 12,
            formula: 'e = -N (dΦ / dt)   |   Vs / Vp = Ns / Np',
            steps: [
              { label: '1. AC Input on Primary', narrationSegment: 'Alternating voltage drives a sinusoidal current through the primary winding.' },
              { label: '2. Mutual Magnetic Flux Φ(t)', narrationSegment: 'The laminated iron core channels alternating flux lines to the secondary coil.' },
              { label: '3. Induced Secondary EMF', narrationSegment: 'By Faraday law, changing flux induces a proportional voltage across the secondary.' },
            ],
          },
          noteGroups: [],
          flowBlocks: [],
        },
      ],
    };
  }

  if (/binary search|array|sorting|quicksort|mergesort|pointer|search/.test(text)) {
    return {
      title: `${topic} — Animated Array Simulation`,
      introduction: `Step-by-step pointer movement and search space halving on a sorted array.`,
      objectives: [`Track low, mid, and high pointers`, `Observe O(log n) halving`],
      summary: `Each comparison eliminates half of the remaining search interval.`,
      keyTakeaways: [`mid = floor((low + high) / 2)`],
      source: 'fallback',
      scenes: [
        {
          sceneNumber: 1,
          sceneType: 'board_teacher',
          animationStyle: 'array_simulation',
          theme: 'matrix_code',
          cameraMotion: 'pan_right',
          transition: 'slide',
          objective: 'Trace low, mid, and high pointers to locate target',
          sceneTitle: 'Binary Search Pointer Trace (Target = 23)',
          narration: 'Watch how low, mid, and high pointers narrow the sorted array by half at every step until target 23 is found.',
          captions: 'Binary search halving sorted array',
          subtitleText: 'Binary search halving sorted array',
          visualDescription: 'Indexed horizontal array with animated low, mid, high pointers',
          animationInstructions: 'Step through low/mid/high states synced with narration',
          duration: perSceneSec,
          ...baseRef,
          visualData: {
            array: [4, 9, 15, 23, 31, 42, 58],
            target: 23,
            frames: [
              { low: 0, mid: 3, high: 6, note: 'Check mid=3 (val=23): Target found!', narrationSegment: 'Start with low at 0 and high at 6; mid index 3 equals 23, target found!' },
            ],
          },
          noteGroups: [],
          flowBlocks: [],
        },
      ],
    };
  }

  if (/photosynthesis|chloroplast|cell|atp|calvin|biology|respiration/.test(text)) {
    return {
      title: `${topic} — Step-by-Step Biological Process`,
      introduction: `Visualizing light-dependent reactions and the Calvin cycle inside the chloroplast.`,
      objectives: [`Track H2O, CO2, and light energy inputs`, `Follow ATP/NADPH and glucose synthesis`],
      summary: `Light energy converts water and carbon dioxide into glucose and oxygen.`,
      keyTakeaways: [`6CO2 + 6H2O + Light -> C6H12O6 + 6O2`],
      source: 'fallback',
      scenes: [
        {
          sceneNumber: 1,
          sceneType: 'board_teacher',
          animationStyle: 'process_cycle',
          theme: 'bio_emerald',
          cameraMotion: 'zoom_in',
          transition: 'fade',
          objective: 'Trace inputs, chloroplast stages, and outputs',
          sceneTitle: 'Light Reactions & Calvin Cycle',
          narration: 'Inside the chloroplast, sunlight splits water molecules to release oxygen and powers the Calvin cycle to build glucose from carbon dioxide.',
          captions: 'Chloroplast stages converting light, H2O, and CO2 into glucose',
          subtitleText: 'Chloroplast stages converting light, H2O, and CO2 into glucose',
          visualDescription: 'Biological cycle diagram with animated molecule particles flowing between stages',
          animationInstructions: 'Animate particles from Inputs -> Thylakoid -> Stroma -> Glucose',
          duration: perSceneSec,
          ...baseRef,
          visualData: {
            equation: '6 CO₂ + 6 H₂O + Sunlight  →  C₆H₁₂O₆ + 6 O₂',
            stages: [
              { title: '1. Light Absorption', detail: 'Chlorophyll + H₂O → O₂ + ATP', narrationSegment: 'Photons excite chlorophyll in thylakoids, splitting water and releasing oxygen.' },
              { title: '2. Energy Carriers', detail: 'ATP & NADPH move to Stroma', narrationSegment: 'ATP and NADPH carry captured chemical energy into the stroma.' },
              { title: '3. Calvin Cycle', detail: 'CO₂ fixed into Glucose (C₆H₁₂O₆)', narrationSegment: 'Finally, the Calvin cycle fixes carbon dioxide into glucose.' },
            ],
          },
          noteGroups: [],
          flowBlocks: [],
        },
      ],
    };
  }

  return {
    title: `${topic} — Adaptive Video Lesson`,
    introduction: `Structured walkthrough of ${topic} in ${subject}.`,
    objectives: [`Understand ${topic} step by step`],
    summary: `Key concepts of ${topic} reviewed.`,
    keyTakeaways: [`Review core definition and workflow of ${topic}`],
    source: 'fallback',
    scenes: [
      {
        sceneNumber: 1,
        sceneType: 'board_teacher',
        animationStyle: 'board_teacher',
        theme: 'chalkboard',
        cameraMotion: 'static',
        transition: 'fade',
        objective: `Introduce ${topic}`,
        sceneTitle: `Introduction to ${topic}`,
        narration: `Welcome! Today we are learning ${topic} in ${subject}. Let us write down the core idea and understand why it matters.`,
        captions: `Introduction to ${topic}`,
        subtitleText: `Introduction to ${topic}`,
        visualDescription: 'Teacher introduces topic on digital board',
        animationInstructions: 'Write note groups sequentially synced with narration',
        duration: perSceneSec,
        ...baseRef,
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
    ],
  };
}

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
  const minScenes = targetMinutes >= 10 ? 7 : targetMinutes >= 5 ? 5 : 3;
  const maxScenes = targetMinutes >= 10 ? 11 : targetMinutes >= 5 ? 8 : 6;
  const perSceneSec = Math.max(12, Math.round((targetMinutes * 60) / ((minScenes + maxScenes) / 2)));
  const presentationMode = detectPresentationMode(userPrompt);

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

  if (isAnyAiConfigured()) {
    try {
      const prompt = `You are MindForge AI's Adaptive Educational Animation Director (1080p 16:9).
Your job is NOT to put different text onto the same generic slideshow. You MUST adapt the scene count, visual theme, animationStyle, cameraMotion, transition, and structured visualData to fit the USER'S EXACT PROMPT and SUBJECT DOMAIN.

USER'S EXACT VIDEO INSTRUCTIONS (HIGHEST PRIORITY):
"${userPrompt}"

LESSON CONTEXT:
- Subject: ${subject || 'General'}
- Topic / Chapter: ${topic}${chapter ? ` (${chapter})` : ''}
- Language: ${language}
- Target Duration: ${targetMinutes} minute(s) (choose between ${minScenes} and ${maxScenes} scenes dynamically based on the topic!)
- Approved Textbook Diagram Assets Available: ${hasDiagramAssets ? 'YES (include "textbook_diagram" for extracted figures when relevant)' : 'NO'}

${
  passageCatalog.length > 0
    ? `APPROVED TEXTBOOK PASSAGES (STRICT SOURCE OF TRUTH — cite supportingPassageKeys like ["P1"]):\n${textbookContext}`
    : `NOTE: No approved textbook passages were found in the database for this topic. Generate an accurate educational visualization clearly matching the user's prompt and set "supportingPassageKeys": [].`
}

CHOOSE THE BEST "animationStyle" PER SCENE FROM THESE SAFE RENDERERS:
1. "table_transform": For DBMS, SQL, normalization, relations. Provide visualData: { "beforeTitle": "...", "beforeHeaders": [...], "beforeRows": [[...]], "afterTitle": "...", "afterTables": [{ "name": "...", "headers": [...], "rows": [[...]] }], "steps": [{ "label": "...", "narrationSegment": "..." }] }
2. "array_simulation": For CS algorithms, binary search, sorting, arrays, memory. Provide visualData: { "array": [number/string...], "target": "...", "frames": [{ "low": 0, "mid": 3, "high": 6, "highlightIndices": [3], "note": "...", "narrationSegment": "..." }] }
3. "magnetic_flux": For Electrical transformers, motors, induction, EM fields. Provide visualData: { "primaryTurns": 6, "secondaryTurns": 12, "formula": "...", "steps": [{ "label": "...", "narrationSegment": "..." }] }
4. "process_cycle": For Biology (photosynthesis, cell cycle, ATP), Chemistry, cyclic processes. Provide visualData: { "equation": "...", "stages": [{ "title": "...", "detail": "...", "narrationSegment": "..." }] }
5. "circuit_flow": For Electrical/Electronics circuits, Ohm's law, RC/RLC. Provide visualData: { "voltage": "12V", "components": ["Source", "Switch", "Resistor R1", "Load"], "formula": "I = V / R", "steps": [{ "label": "...", "narrationSegment": "..." }] }
6. "formula_derivation": For Physics/Math derivations & plots. Provide visualData: { "steps": [{ "equation": "...", "meaning": "...", "narrationSegment": "..." }] }
7. "animated_flowchart": For step-by-step workflows drawn 1 block at a time. Provide flowBlocks: [{ "id": "b1", "label": "...", "detail": "...", "narrationSegment": "..." }]
8. "textbook_diagram": ONLY when Textbook Diagram Assets Available is YES. Provide calloutLabel & panZoomFocus.
9. "board_teacher": For conceptual intros, analogies, or key exam takeaways. Provide noteGroups: [{ "points": [...], "narrationSegment": "..." }]

CHOOSE "theme": ${
  presentationMode === 'handwriting'
    ? '"notebook_paper" (MANDATORY: student asked for HANDWRITING mode — use ruled notebook paper, crisp handwritten-style short points, boxed formulas, and hand-drawn diagrams/tables!)'
    : presentationMode === 'html_animation'
    ? '"html_stage" (MANDATORY: student asked for HTML ANIMATION mode — populate visualData.htmlAnimation for EVERY scene: { "layout": "flow_pipeline | orbit_cycle | split_compare | pulse_architecture", "badge": "Concept Tag", "centerTitle": "Core Concept", "nodes": [{ "title": "Step/Part", "detail": "2-6 words", "entityType": "doctor | hospital | database | network | electric | plant | cpu | security | book | gear", "motion": "float | pulse | slide", "narrationSegment": "Exact spoken explanation for this node" }] })'
    : '"neso_whiteboard" (default clean Neso-Academy style white lecture board) | "blueprint" | "lab_dark" | "bio_emerald" | "matrix_code"'
}
CHOOSE "cameraMotion": "static" | "zoom_in" | "pan_left" | "pan_right" | "pulse_focus"
CHOOSE "transition": "fade" | "slide" | "zoom" | "wipe"

CRITICAL SYNC RULE:
For multi-step renderers (table_transform.steps, array_simulation.frames, magnetic_flux.steps, process_cycle.stages, circuit_flow.steps, formula_derivation.steps, animated_flowchart.flowBlocks, board_teacher.noteGroups), each step's "narrationSegment" is spoken while that exact step animates on screen!

Return ONLY valid JSON:
{
  "title": "Specific lesson title",
  "introduction": "Brief 1-2 sentence overview",
  "objectives": ["Objective 1", "Objective 2"],
  "summary": "Concise recap",
  "keyTakeaways": ["Takeaway 1", "Takeaway 2"],
  "scenes": [
    {
      "sceneNumber": 1,
      "objective": "What student learns in this scene",
      "sceneType": "board_teacher | animated_flowchart | textbook_diagram",
      "animationStyle": "table_transform | array_simulation | magnetic_flux | process_cycle | circuit_flow | formula_derivation | animated_flowchart | textbook_diagram | board_teacher",
      "theme": "blueprint",
      "cameraMotion": "zoom_in",
      "transition": "slide",
      "sceneTitle": "Scene title",
      "narration": "Full spoken voiceover for this scene",
      "captions": "Concise subtitle text",
      "visualDescription": "Detailed prompt-specific visual description (used for scene asset generation if needed)",
      "animationInstructions": "Specific motion/camera/highlight cues",
      "supportingPassageKeys": ["P1"],
      "duration": ${perSceneSec},
      "visualData": {},
      "noteGroups": [],
      "flowBlocks": [],
      "calloutLabel": "",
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
          title: String(parsed.title || `${topic} — Adaptive Video Lesson`),
          introduction: String(parsed.introduction || ''),
          objectives: Array.isArray(parsed.objectives) ? parsed.objectives.map(String).slice(0, 5) : [],
          summary: String(parsed.summary || ''),
          keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways.map(String).slice(0, 5) : [],
          source: 'gemini',
          scenes: parsed.scenes.slice(0, 12).map((s, idx) => {
            const animStyle = VALID_ANIMATION_STYLES.includes(s.animationStyle)
              ? s.animationStyle
              : VALID_ANIMATION_STYLES.includes(s.sceneType)
              ? s.sceneType
              : 'board_teacher';
            const st =
              animStyle === 'textbook_diagram'
                ? 'textbook_diagram'
                : animStyle === 'animated_flowchart'
                ? 'animated_flowchart'
                : 'board_teacher';
            const theme =
              presentationMode === 'handwriting'
                ? 'notebook_paper'
                : presentationMode === 'html_animation'
                ? 'html_stage'
                : VALID_THEMES.includes(s.theme)
                ? s.theme
                : 'neso_whiteboard';
            const keys = Array.isArray(s.supportingPassageKeys)
              ? s.supportingPassageKeys.map((k) => String(k).trim().toUpperCase())
              : [];
            const matchedPassages = keys
              .map((k) => passageCatalog.find((p) => p.key === k))
              .filter(Boolean);
            const primaryPassage =
              matchedPassages[0] || (passageCatalog.length > 0 ? passageCatalog[idx % passageCatalog.length] : null);

            return {
              sceneNumber: Number(s.sceneNumber) || idx + 1,
              objective: String(s.objective || ''),
              sceneType: st,
              animationStyle: animStyle,
              theme,
              cameraMotion: String(s.cameraMotion || 'static'),
              transition: String(s.transition || 'fade'),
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
              visualData: s.visualData && typeof s.visualData === 'object' ? s.visualData : {},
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
      console.warn('Video Script & Scene Planner AI failed, using prompt-aware fallback:', err.message);
    }
  }

  return buildPromptAwareFallback({
    userPrompt,
    subject,
    topic,
    chapter,
    perSceneSec,
    hasDiagramAssets,
    fallbackPrimary: passageCatalog[0] || null,
  });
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
  let openAiCount = 0;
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
        animationStyle: scene.animationStyle === 'textbook_diagram' ? 'board_teacher' : scene.animationStyle,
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

    // Optional prompt-specific supporting illustration for up to 2 conceptual scenes (never for formulas/circuits)
    let supportingAsset = null;
    if (
      openAiCount < 2 &&
      ['board_teacher', 'process_cycle'].includes(scene.animationStyle || scene.sceneType) &&
      scene.visualDescription &&
      !/circuit|formula|equation|derivation|schematic|table|array/i.test(`${scene.sceneTitle} ${scene.visualDescription}`)
    ) {
      openAiCount += 1;
      supportingAsset = await generateSupportingIllustration({
        sceneTitle: scene.sceneTitle,
        visualDescription: scene.visualDescription,
        topic,
      });
    }

    resolvedScenes.push({
      ...scene,
      assetUrl: supportingAsset?.assetUrl || '',
      assetSource: supportingAsset?.assetSource || scene.animationStyle || scene.sceneType || 'board_teacher',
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
  presentationMode = 'neso_whiteboard',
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
      presentationMode,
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
    const durMins = job.useDefaultDuration ? 2 : job.durationMinutes;
    const cacheKey = hasUploaded
      ? ''
      : buildVideoCacheKey({
          subject: job.subject,
          topic: job.topic,
          userPrompt: job.userPrompt,
          textbookId: knowledge.matchedBook?.textbookId,
          edition: knowledge.matchedBook?.edition,
          language: job.language,
          durationMinutes: durMins,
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

    const presentationMode = detectPresentationMode(job.userPrompt);
    const rendered = await renderVideoManifestAdapter({
      timeline: resolved,
      subject: job.subject,
      topic: job.topic,
      language: job.language,
      durationMinutes: durMins,
      presentationMode,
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
      presentationMode,
      title: rendered.manifest.title,
      introduction: rendered.manifest.introduction,
      objectives: rendered.manifest.objectives,
      scenes: resolved.scenes.map((s) => ({
        sceneNumber: s.sceneNumber,
        objective: s.objective || '',
        sceneTitle: s.sceneTitle,
        sceneType: s.sceneType,
        animationStyle: s.animationStyle || s.sceneType || 'board_teacher',
        theme: s.theme || 'chalkboard',
        cameraMotion: s.cameraMotion || 'static',
        transition: s.transition || 'fade',
        narration: s.narration,
        captions: s.captions,
        subtitleText: s.subtitleText || s.captions,
        visualType: s.sceneType === 'textbook_diagram' ? 'diagram' : s.sceneType === 'animated_flowchart' ? 'flow' : 'intro',
        visualDescription: s.visualDescription || '',
        visualData: s.visualData || {},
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
