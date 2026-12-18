const crypto = require('crypto');
const { getGeminiClient, getGeminiModel, isGeminiConfigured, isAnyAiConfigured, generateWithTimeout } = require('../config/gemini');
const Explanation = require('../models/Explanation');

function hashContext(str) {
  return crypto.createHash('sha256').update(str || '').digest('hex').slice(0, 16);
}

function safeParseJson(rawText) {
  if (!rawText) return null;
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function extractTopicsFromMaterial(text, subjectName, materialType) {
  const client = getGeminiClient();
  const snippet = (text || '').slice(0, 12000);

  if (client && snippet.length > 30) {
    try {
      const prompt = `You are an academic curriculum analyzer for MindForge AI.
Analyze the following ${materialType} text for subject "${subjectName}".
Extract:
1. "topics": an array of 5-10 concise topic names found in the text.
2. "importantTopics": an array of up to 5 high-yield or recurring exam topics with { "topic": string, "frequency": number (1-5), "examWeight": number (0.5-1.0), "reason": string }.
Only extract topics actually supported by the provided text. Do not invent topics.

TEXT:
${snippet}

Return ONLY valid JSON: { "topics": [...], "importantTopics": [...] }`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 12000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.topics)) {
        return {
          topics: parsed.topics.slice(0, 12),
          importantTopics: Array.isArray(parsed.importantTopics) ? parsed.importantTopics.slice(0, 6) : [],
          source: 'gemini',
        };
      }
    } catch (err) {
      console.warn('Gemini topic extraction failed, using heuristic fallback:', err.message);
    }
  }

  // Heuristic fallback (transparently labelled)
  // 1. Try line/bullet/heading splits first
  const rawSegments = (text || '')
    .split(/[\n•●▪\-–;]+/)
    .map((s) => s.replace(/^\s*(\d+\.|\(?[a-zA-Z]\)|Unit\s*\d+:?|Chapter\s*\d+:?)\s*/i, '').trim())
    .filter((s) => s.length >= 4 && s.length <= 55 && !/^(page\s+\d+|table of contents|syllabus|notes)$/i.test(s));

  // 2. Also extract capitalized multi-word phrases (e.g., "Binary Search Tree", "Dynamic Programming")
  const phraseMatches = (text || '').match(/\b([A-Z][a-zA-Z0-9]+(?:[ ]+[A-Z][a-zA-Z0-9]+){1,3})\b/g) || [];
  const phraseCounts = new Map();
  for (const p of phraseMatches) {
    const clean = p.trim();
    if (clean.length >= 5 && clean.length <= 45) {
      phraseCounts.set(clean, (phraseCounts.get(clean) || 0) + 1);
    }
  }
  const topPhrases = Array.from(phraseCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([phrase]) => phrase);

  const combined = [...new Set([...topPhrases.slice(0, 6), ...rawSegments])];
  const uniqueTopics = combined.slice(0, 8);
  if (uniqueTopics.length === 0) {
    uniqueTopics.push(`${subjectName} Core Concepts`);
  }

  return {
    topics: uniqueTopics,
    importantTopics: uniqueTopics.slice(0, 4).map((t, idx) => ({
      topic: t,
      frequency: Math.max(1, 4 - idx),
      examWeight: Number(Math.max(0.6, 0.9 - idx * 0.08).toFixed(2)),
      reason: 'Extracted via keyword heuristic fallback (set GEMINI_API_KEY in backend/.env for deep AI analysis).',
    })),
    source: 'heuristic-fallback',
  };
}

function shuffleOptions(q) {
  if (!q || !Array.isArray(q.options) || q.options.length !== 4) return q;
  const keys = ['A', 'B', 'C', 'D'];
  const items = q.options.map((o) => ({
    text: o.text,
    misconceptionLabel: o.misconceptionLabel || '',
    isCorrect: Boolean(o.isCorrect || o.key === q.correctAnswer),
  }));
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  let newCorrect = 'A';
  const shuffled = items.map((item, idx) => {
    const key = keys[idx];
    if (item.isCorrect) newCorrect = key;
    return {
      key,
      text: item.text,
      isCorrect: item.isCorrect,
      misconceptionLabel: item.isCorrect ? '' : item.misconceptionLabel,
    };
  });
  return { ...q, options: shuffled, correctAnswer: newCorrect };
}

async function generateQuizQuestions({
  subjectName,
  conceptName,
  materialText = '',
  difficulty = 'Intermediate',
  count = 4,
}) {
  const client = getGeminiClient();
  const contextSnippet = (materialText || '').slice(0, 3000);

  if (client) {
    try {
      const prompt = `Generate ${count} ${difficulty} MCQs for ${subjectName} (${conceptName}).
${contextSnippet ? `Context:\n${contextSnippet}` : 'Use standard curriculum.'}

Return ONLY a JSON array where EVERY object has this exact schema:
[
  {
    "questionText": "...",
    "options": [
      { "key": "A", "text": "...", "isCorrect": false, "misconceptionLabel": "specific mistake" },
      { "key": "B", "text": "...", "isCorrect": true, "misconceptionLabel": "" },
      { "key": "C", "text": "...", "isCorrect": false, "misconceptionLabel": "specific mistake" },
      { "key": "D", "text": "...", "isCorrect": false, "misconceptionLabel": "specific mistake" }
    ],
    "correctAnswer": "B",
    "explanation": "...",
    "difficulty": "${difficulty}",
    "sourceCitation": "Uploaded material or Standard curriculum"
  }
]`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 25000,
      });

      const parsed = safeParseJson(response.text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return { questions: parsed.map(shuffleOptions), source: 'gemini' };
      }
    } catch (err) {
      console.warn('Gemini quiz generation failed:', err.message);
    }
  }

  return { questions: null, source: 'material-fallback' };
}

async function generatePersonalizedExplanation({
  conceptId,
  conceptName,
  questionText,
  studentAnswered,
  correctAnswer,
  misconceptionLabel,
  missingPrerequisiteConcept,
  language = 'English',
  materialContext = '',
}) {
  const contextHash = hashContext(materialContext.slice(0, 1500));
  const cacheKey = `${conceptId || conceptName}::${misconceptionLabel}::${language}::${contextHash}`;

  const cached = await Explanation.findOne({ cacheKey });
  if (cached) {
    cached.hitCount += 1;
    await cached.save();
    return { explanation: cached, cached: true };
  }

  const hasMaterial = Boolean(materialContext && materialContext.trim().length > 40);
  const client = getGeminiClient();

  if (client) {
    try {
      const prompt = `You are MindForge AI, an empathetic 1-on-1 adaptive tutor inspired by Bloom's 2-Sigma tutoring.
A student answered a question incorrectly. Generate a structured 9-part explanation in **${language}** (if Telugu or Hindi, write natural, clear explanations in that language's script, keeping technical terms like O(log n) or BST readable).

Context:
- Concept: ${conceptName}
- Question: ${questionText}
- Student Answered: ${studentAnswered}
- Correct Answer: ${correctAnswer}
- Detected Misconception: ${misconceptionLabel}
- Missing Prerequisite Concept: ${missingPrerequisiteConcept}
- Uploaded Study Material Context: ${hasMaterial ? materialContext.slice(0, 4000) : 'NONE PROVIDED'}

If Uploaded Study Material Context is NONE PROVIDED or does not cover this question, explicitly state that in "materialLimitationNote" instead of fabricating a citation.

Return ONLY valid JSON with these exact keys:
{
  "studentAnswered": "${studentAnswered}",
  "correctAnswer": "${correctAnswer}",
  "whySelectedIsIncorrect": "...",
  "misconceptionBehindMistake": "...",
  "missingPrerequisiteConcept": "${missingPrerequisiteConcept}",
  "simpleExplanation": "...",
  "realWorldExample": "...",
  "correctiveExercise": "...",
  "followUpQuestion": "...",
  "groundedInMaterial": ${hasMaterial},
  "materialLimitationNote": "..."
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 12000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && parsed.whySelectedIsIncorrect) {
        const saved = await Explanation.create({
          cacheKey,
          conceptId: conceptId || undefined,
          conceptName,
          misconceptionLabel,
          language,
          sourceContextHash: contextHash,
          studentAnswered: parsed.studentAnswered || studentAnswered,
          correctAnswer: parsed.correctAnswer || correctAnswer,
          whySelectedIsIncorrect: parsed.whySelectedIsIncorrect,
          misconceptionBehindMistake: parsed.misconceptionBehindMistake || misconceptionLabel,
          missingPrerequisiteConcept: parsed.missingPrerequisiteConcept || missingPrerequisiteConcept,
          simpleExplanation: parsed.simpleExplanation,
          realWorldExample: parsed.realWorldExample,
          correctiveExercise: parsed.correctiveExercise,
          followUpQuestion: parsed.followUpQuestion,
          groundedInMaterial: Boolean(parsed.groundedInMaterial && hasMaterial),
          materialLimitationNote:
            parsed.materialLimitationNote ||
            (hasMaterial
              ? 'Grounded in your uploaded study materials.'
              : 'Uploaded study materials did not contain enough detail for this specific question; explanation uses standard curriculum principles.'),
          source: 'gemini',
        });
        return { explanation: saved, cached: false };
      }
    } catch (err) {
      console.warn('Gemini explanation generation failed:', err.message);
    }
  }

  // Clearly labelled fallback when Gemini API key is not configured or unavailable
  const fallbackTemplates = {
    English: {
      whySelectedIsIncorrect: `"${studentAnswered}" does not satisfy the core property of ${conceptName}.`,
      misconceptionBehindMistake: misconceptionLabel,
      simpleExplanation: `To master ${conceptName}, remember why "${correctAnswer}" is right: it directly follows from ${missingPrerequisiteConcept}.`,
      realWorldExample: `Think of ${conceptName} like looking up a word in a sorted dictionary: you eliminate half the pages at each step rather than reading page by page.`,
      correctiveExercise: `Write down a 3-step trace of ${conceptName} on a small input of size 5 and verify each invariant from ${missingPrerequisiteConcept}.`,
      followUpQuestion: `If the input size doubles in ${conceptName}, how does the number of steps change?`,
    },
    Telugu: {
      whySelectedIsIncorrect: `"${studentAnswered}" అనే సమాధానం ${conceptName} యొక్క ప్రధాన నియమానికి సరిపోదు.`,
      misconceptionBehindMistake: `${misconceptionLabel} (అపోహ గుర్తించబడింది)`,
      simpleExplanation: `${conceptName} అర్థం చేసుకోవడానికి ముందుగా ${missingPrerequisiteConcept} పునాదిని గుర్తుంచుకోండి. అందుకే "${correctAnswer}" సరైన సమాధానం.`,
      realWorldExample: `నిఘంటువులో (Dictionary) పదాన్ని వెతకడం లాగా: ప్రతి అడుగులో సగం పేజీలను వదిలేస్తాము.`,
      correctiveExercise: `5 అంశాల చిన్న ఉదాహరణ తీసుకొని ${conceptName} దశలను వరుసగా వ్రాయండి.`,
      followUpQuestion: `ఇన్‌పుట్ పరిమాణం రెట్టింపు అయితే ${conceptName} లో ఎన్ని అదనపు దశలు అవసరం అవుతాయి?`,
    },
    Hindi: {
      whySelectedIsIncorrect: `"${studentAnswered}" विकल्प ${conceptName} के मुख्य नियम से मेल नहीं खाता है।`,
      misconceptionBehindMistake: `${misconceptionLabel} (गलतफहमी की पहचान)`,
      simpleExplanation: `${conceptName} को समझने के लिए पहले ${missingPrerequisiteConcept} की बुनियाद को समझना जरूरी है। इसी कारण "${correctAnswer}" सही उत्तर है।`,
      realWorldExample: `इसे शब्दकोश (Dictionary) में शब्द खोजने जैसा समझें: हर कदम पर आधे पन्ने छोड़ दिए जाते हैं।`,
      correctiveExercise: `5 तत्वों का एक छोटा उदाहरण लेकर ${conceptName} के प्रत्येक चरण को लिखें और जांचें।`,
      followUpQuestion: `यदि इनपुट का आकार दोगुना हो जाए, तो ${conceptName} में कितने अतिरिक्त चरण लगेंगे?`,
    },
  };

  const t = fallbackTemplates[language] || fallbackTemplates.English;
  const savedFallback = await Explanation.create({
    cacheKey,
    conceptId: conceptId || undefined,
    conceptName,
    misconceptionLabel,
    language,
    sourceContextHash: contextHash,
    studentAnswered,
    correctAnswer,
    whySelectedIsIncorrect: t.whySelectedIsIncorrect,
    misconceptionBehindMistake: t.misconceptionBehindMistake,
    missingPrerequisiteConcept,
    simpleExplanation: t.simpleExplanation,
    realWorldExample: t.realWorldExample,
    correctiveExercise: t.correctiveExercise,
    followUpQuestion: t.followUpQuestion,
    groundedInMaterial: false,
    materialLimitationNote: isGeminiConfigured()
      ? 'Gemini API call failed; showing labelled fallback explanation.'
      : 'Demo fallback explanation (set GEMINI_API_KEY in backend/.env for live Gemini AI explanations).',
    source: 'fallback',
  });

  return { explanation: savedFallback, cached: false };
}

async function answerAssistantQuestion({ question, topic = '', language = 'English', materialContext = '' }) {
  const client = getGeminiClient();
  const hasMaterial = Boolean(materialContext && materialContext.trim().length > 30);

  if (client) {
    try {
      const prompt = `You are MindForge AI's helpful Study Assistant. Answer the student's question directly, accurately, and concisely in ${language}.
Always prioritize answering the student's actual question directly, even if it is unrelated to the optional topic label below.
${topic ? `Optional topic label (use only if relevant to the question): ${topic}` : ''}
${hasMaterial ? `Uploaded study material excerpt (use only if relevant to the question):\n${materialContext.slice(0, 2500)}` : ''}

Student's question: ${question}

Return ONLY valid JSON:
{
  "answer": "Clear direct answer to the student's question",
  "example": "A brief helpful example (optional, or empty string)"
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 12000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && parsed.answer) {
        return {
          answer: parsed.answer,
          example: parsed.example || '',
          source: 'gemini',
        };
      }
    } catch (err) {
      console.warn('Gemini assistant chat failed:', err.message);
    }
  }

  return {
    answer: `Unable to reach live AI right now to answer "${question}". Please try again shortly.`,
    example: '',
    source: 'fallback',
  };
}

function normalizeMindMapNode(node, depth = 0, prefix = 'n') {
  if (!node || typeof node !== 'object') return null;
  const label = String(node.label || 'Concept').trim().slice(0, 80);
  const childrenRaw = Array.isArray(node.children) && depth < 3 ? node.children.slice(0, 6) : [];
  const children = childrenRaw
    .map((c, idx) => normalizeMindMapNode(c, depth + 1, `${prefix}-${idx}`))
    .filter(Boolean);

  return {
    id: String(node.id || prefix),
    label,
    description: String(node.description || '').trim(),
    examples: Array.isArray(node.examples) ? node.examples.map(String).slice(0, 4) : [],
    relationships: Array.isArray(node.relationships) ? node.relationships.map(String).slice(0, 4) : [],
    examFacts: Array.isArray(node.examFacts) ? node.examFacts.map(String).slice(0, 3) : [],
    children,
  };
}

async function generateMindMap({ subject, topic, instructions = '' }) {
  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = `Create an academic mind map for:
- Subject: ${subject}
- Topic: ${topic}
${instructions ? `- Additional instructions: ${instructions}` : ''}

Return ONLY valid JSON for the root node with 3-5 main branches, each having 2-4 subtopics:
{
  "id": "root",
  "label": "${topic}",
  "description": "Clear overview of ${topic}",
  "examples": ["example 1"],
  "relationships": ["connects to ..."],
  "examFacts": ["high-yield exam fact"],
  "children": [
    {
      "id": "b1",
      "label": "Main Branch",
      "description": "...",
      "examples": ["..."],
      "relationships": ["..."],
      "examFacts": ["..."],
      "children": [
        { "id": "b1-1", "label": "Subtopic", "description": "...", "examples": ["..."], "relationships": [], "examFacts": [], "children": [] }
      ]
    }
  ]
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 20000,
      });

      const parsed = safeParseJson(response.text);
      const normalized = normalizeMindMapNode(parsed, 0, 'root');
      if (normalized && normalized.children.length > 0) {
        return { tree: normalized, source: 'gemini' };
      }
    } catch (err) {
      console.warn('Gemini mind map generation failed:', err.message);
    }
  }

  return {
    tree: {
      id: 'root',
      label: topic,
      description: `Core overview of ${topic} in ${subject}.`,
      examples: [`Practical application of ${topic}`],
      relationships: [`Part of ${subject}`],
      examFacts: [`Understand definitions, properties, and edge cases of ${topic}.`],
      children: [
        {
          id: 'b1',
          label: 'Core Principles',
          description: `Foundational rules and definitions of ${topic}.`,
          examples: [],
          relationships: ['Builds foundation for advanced concepts'],
          examFacts: ['Frequently tested in short-answer questions'],
          children: [],
        },
        {
          id: 'b2',
          label: 'Mechanism & Workflow',
          description: `Step-by-step operation of ${topic}.`,
          examples: [],
          relationships: ['Depends on Core Principles'],
          examFacts: ['Trace step-by-step for numerical/diagram questions'],
          children: [],
        },
        {
          id: 'b3',
          label: 'Applications & Trade-offs',
          description: `Where ${topic} is used and its advantages/limitations.`,
          examples: [],
          relationships: ['Compared with alternative approaches'],
          examFacts: ['Commonly asked in comparison questions'],
          children: [],
        },
      ],
    },
    source: 'fallback',
  };
}

async function expandMindMapBranch({ subject, topic, nodeLabel }) {
  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = `Expand the concept "${nodeLabel}" under topic "${topic}" (${subject}) into 2-4 subtopics.
Return ONLY a JSON array of child nodes:
[
  { "id": "exp-1", "label": "...", "description": "...", "examples": ["..."], "relationships": ["..."], "examFacts": ["..."], "children": [] }
]`;
      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 14000,
      });
      const parsed = safeParseJson(response.text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return {
          children: parsed.map((n, i) => normalizeMindMapNode(n, 2, `exp-${Date.now()}-${i}`)).filter(Boolean),
          source: 'gemini',
        };
      }
    } catch (err) {
      console.warn('Gemini branch expansion failed:', err.message);
    }
  }

  return {
    children: [
      {
        id: `exp-${Date.now()}-1`,
        label: `${nodeLabel} — Key Rule`,
        description: `Essential invariant or rule for ${nodeLabel}.`,
        examples: [],
        relationships: [`Detail of ${nodeLabel}`],
        examFacts: [],
        children: [],
      },
      {
        id: `exp-${Date.now()}-2`,
        label: `${nodeLabel} — Example`,
        description: `Concrete example demonstrating ${nodeLabel}.`,
        examples: [],
        relationships: [`Illustrates ${nodeLabel}`],
        examFacts: [],
        children: [],
      },
    ],
    source: 'fallback',
  };
}

async function generateVideoOverview({ subject, topic, level = 'Beginner', durationMinutes = 2, language = 'English' }) {
  const sceneCount = durationMinutes >= 5 ? 10 : durationMinutes >= 3 ? 9 : 8;
  const totalSeconds = Math.max(120, durationMinutes * 60);
  const perSceneSec = Math.max(12, Math.round(totalSeconds / sceneCount));
  const allowedTypes = [
    'table_split',
    'queue_gantt',
    'packet_network',
    'tree_graph',
    'formula_plot',
    'process_flow',
    'intro',
    'flow',
    'phases',
    'comparison',
    'timeline',
    'summary',
  ];

  if (isAnyAiConfigured()) {
    try {
      const prompt = `Create a rich, BYJU'S-style visual storytelling educational animated lesson script in ${language} for:
- Subject: ${subject}
- Topic: ${topic}
- Level: ${level} (if Beginner, explain from absolute zero with simple analogies)
- Target Scenes: ${sceneCount}

CRITICAL RULES:
1. Do NOT use a generic template. Choose the most appropriate topic-specific "visualType" for EACH scene:
   - "table_split": for database tables, normalization (1NF/2NF/3NF), SQL Joins (INNER/LEFT/RIGHT), or relational algebra (include "tables": [{ "name": "...", "columns": ["..."], "rows": [["..."]] }])
   - "queue_gantt": for OS process scheduling (FCFS/SJF/RR), queues, pipelines, or timelines (include "nodes": ["P1 (4ms)", "P2 (2ms)", ...])
   - "packet_network": for networking, client-server, data transmission, or distributed systems (include "nodes": ["Client", "Router", "Server", ...])
   - "tree_graph": for B+ Trees, ER Models, hierarchies, graphs, or concept maps (include "nodes": ["Root", "Branch 1", "Branch 2", "Leaf 1", "Leaf 2"])
   - "formula_plot": for math formulas, complexity curves, or step-by-step calculations (include "formula": "...", "nodes": ["Step 1", "Step 2", "Result"])
   - "process_flow": for general step-by-step mechanisms, ACID transactions, or workflows (include "nodes": ["Step 1", "Step 2", "Step 3", "Step 4"])
2. Include these 8+ progressive scenes:
   Scene 1: Introduction (why it matters + engaging hook)
   Scene 2: Basic Concept & Real-Life Analogy (simple everyday analogy)
   Scene 3: Detailed Explanation (core building blocks, one at a time)
   Scene 4: How It Works (step-by-step animated mechanism)
   Scene 5: Practical Example (concrete walkthrough with real values/tables)
   Scene 6: Important Points & Edge Cases (key definitions/rules)
   Scene 7: Visual Recap (concept summary map)
   Scene 8: Knowledge Check (include "quizQuestion" with 4 options so the student can pause and answer!)
   (Add more detailed scenes if ${sceneCount} > 8)
3. Every scene MUST include "terms": [{ "term": "...", "definition": "..." }] (1-3 key terms explained simply).

Return ONLY valid JSON:
{
  "title": "...",
  "introduction": "...",
  "objectives": ["...", "..."],
  "scenes": [
    {
      "sceneTitle": "...",
      "narration": "Warm, clear spoken explanation in ${language} suitable for a beginner",
      "captions": "Concise on-screen caption",
      "visualType": "table_split | queue_gantt | packet_network | tree_graph | formula_plot | process_flow",
      "visualData": {
        "nodes": ["Item 1", "Item 2", "Item 3"],
        "highlight": "Key concept to emphasize",
        "definition": "Important definition or formula",
        "analogy": "Optional everyday analogy",
        "formula": "Optional formula",
        "tables": [
          { "name": "Table A", "columns": ["Col1", "Col2"], "rows": [["v1", "v2"]] }
        ]
      },
      "terms": [
        { "term": "Key Term", "definition": "Simple 1-sentence meaning" }
      ],
      "quizQuestion": null,
      "animationInstructions": "Brief visual motion cue",
      "duration": ${perSceneSec}
    }
  ],
  "summary": "...",
  "keyTakeaways": ["...", "..."]
}
For the final Knowledge Check scene, set "quizQuestion" to:
{ "question": "...", "options": ["A", "B", "C", "D"], "correctAnswer": "A", "explanation": "..." }`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 26000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        const scenes = parsed.scenes.slice(0, 12).map((s, idx) => ({
          sceneTitle: String(s.sceneTitle || `Scene ${idx + 1}`),
          narration: String(s.narration || s.captions || ''),
          captions: String(s.captions || s.narration || ''),
          visualType: allowedTypes.includes(s.visualType) ? s.visualType : 'process_flow',
          visualData: {
            nodes: Array.isArray(s.visualData?.nodes) ? s.visualData.nodes.map(String).slice(0, 6) : [topic],
            highlight: String(s.visualData?.highlight || s.sceneTitle || topic),
            definition: String(s.visualData?.definition || ''),
            analogy: s.visualData?.analogy ? String(s.visualData.analogy) : '',
            formula: s.visualData?.formula ? String(s.visualData.formula) : '',
            tables: Array.isArray(s.visualData?.tables)
              ? s.visualData.tables.slice(0, 2).map((t) => ({
                  name: String(t.name || 'Table'),
                  columns: Array.isArray(t.columns) ? t.columns.map(String).slice(0, 5) : [],
                  rows: Array.isArray(t.rows) ? t.rows.slice(0, 4).map((r) => (Array.isArray(r) ? r.map(String).slice(0, 5) : [])) : [],
                }))
              : [],
          },
          terms: Array.isArray(s.terms)
            ? s.terms.slice(0, 4).map((t) => ({
                term: String(t.term || ''),
                definition: String(t.definition || ''),
              })).filter((t) => t.term)
            : [],
          quizQuestion:
            s.quizQuestion && s.quizQuestion.question && Array.isArray(s.quizQuestion.options)
              ? {
                  question: String(s.quizQuestion.question),
                  options: s.quizQuestion.options.map(String).slice(0, 4),
                  correctAnswer: String(s.quizQuestion.correctAnswer || s.quizQuestion.options[0] || ''),
                  explanation: String(s.quizQuestion.explanation || ''),
                }
              : null,
          animationInstructions: String(s.animationInstructions || 'Step-by-step reveal'),
          duration: Math.min(60, Math.max(10, Number(s.duration) || perSceneSec)),
        }));

        return {
          title: String(parsed.title || `${topic} — Visual Overview`),
          introduction: String(parsed.introduction || ''),
          objectives: Array.isArray(parsed.objectives) ? parsed.objectives.map(String).slice(0, 5) : [],
          scenes,
          summary: String(parsed.summary || ''),
          keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways.map(String).slice(0, 6) : [],
          source: response.provider || 'gemini',
        };
      }
    } catch (err) {
      console.warn('AI video overview generation failed:', err.message);
    }
  }

  return {
    title: `${topic} — Animated Overview`,
    introduction: `A ${level}-level visual walkthrough of ${topic} in ${subject}.`,
    objectives: [`Understand core mechanics of ${topic}`, `Apply ${topic} with a practical example`, `Identify key exam takeaways`],
    scenes: [
      {
        sceneTitle: `1. Introduction to ${topic}`,
        narration: `Welcome! Today we explore ${topic} in ${subject} at the ${level} level and why it matters.`,
        captions: `Introduction to ${topic} (${subject})`,
        visualType: 'process_flow',
        visualData: { nodes: [subject, topic, 'Why It Matters'], highlight: topic, definition: `Core concept in ${subject}`, analogy: '', formula: '', tables: [] },
        terms: [{ term: topic, definition: `Foundational concept covered in ${subject}.` }],
        quizQuestion: null,
        animationInstructions: 'Fade in central concept',
        duration: perSceneSec,
      },
      {
        sceneTitle: '2. Basic Concept & Real-Life Analogy',
        narration: `Think of ${topic} like organizing items cleanly so you never lose or duplicate information.`,
        captions: 'Simple everyday analogy',
        visualType: 'process_flow',
        visualData: { nodes: ['Everyday Problem', 'Core Idea', 'Clean Solution'], highlight: 'Core Idea', definition: '', analogy: `Organizing ${topic} step by step`, formula: '', tables: [] },
        terms: [{ term: 'Core Invariant', definition: 'The rule that keeps data or steps consistent.' }],
        quizQuestion: null,
        animationInstructions: 'Analogy card reveal',
        duration: perSceneSec,
      },
      {
        sceneTitle: '3. Detailed Building Blocks',
        narration: `Let us break ${topic} into its key building blocks one at a time.`,
        captions: 'Core components of the concept',
        visualType: 'tree_graph',
        visualData: { nodes: [topic, 'Component A', 'Component B', 'Result'], highlight: 'Component A', definition: '', analogy: '', formula: '', tables: [] },
        terms: [],
        quizQuestion: null,
        animationInstructions: 'Layer-by-layer build',
        duration: perSceneSec,
      },
      {
        sceneTitle: '4. How It Works Step by Step',
        narration: `${topic} operates through structured stages where each step preserves key rules.`,
        captions: 'How the mechanism flows step by step',
        visualType: 'process_flow',
        visualData: { nodes: ['Input / State', 'Core Operation', 'Validation', 'Verified Output'], highlight: 'Core Operation', definition: '', analogy: '', formula: '', tables: [] },
        terms: [],
        quizQuestion: null,
        animationInstructions: 'Sequential node highlight',
        duration: perSceneSec,
      },
      {
        sceneTitle: '5. Practical Example',
        narration: `Let us trace a concrete example of ${topic} from start to finish.`,
        captions: 'Worked practical walkthrough',
        visualType: 'process_flow',
        visualData: { nodes: ['Initial Input', 'Apply Rule', 'Intermediate Check', 'Final Result'], highlight: 'Apply Rule', definition: '', analogy: '', formula: '', tables: [] },
        terms: [],
        quizQuestion: null,
        animationInstructions: 'Step-by-step trace',
        duration: perSceneSec,
      },
      {
        sceneTitle: '6. Important Points & Edge Cases',
        narration: `Watch out for common exam traps and boundary conditions in ${topic}.`,
        captions: 'Key rules and common mistakes',
        visualType: 'comparison',
        visualData: { nodes: ['Key Rule', 'Common Mistake', 'Exam Tip'], highlight: 'Key Rule', definition: '', analogy: '', formula: '', tables: [] },
        terms: [],
        quizQuestion: null,
        animationInstructions: 'Highlight warnings',
        duration: perSceneSec,
      },
      {
        sceneTitle: '7. Visual Recap',
        narration: `To summarize ${topic}, focus on its core definition, mechanism, and real-world use.`,
        captions: `Recap of ${topic}`,
        visualType: 'summary',
        visualData: { nodes: ['Definition', 'Working', 'Example', 'Exam Points'], highlight: 'Working', definition: '', analogy: '', formula: '', tables: [] },
        terms: [],
        quizQuestion: null,
        animationInstructions: 'Summary card reveal',
        duration: perSceneSec,
      },
      {
        sceneTitle: '8. Knowledge Check',
        narration: `Pause and test your understanding of ${topic} with this quick check question.`,
        captions: 'Quick self-check quiz',
        visualType: 'summary',
        visualData: { nodes: ['Pause', 'Choose Answer', 'Verify'], highlight: 'Choose Answer', definition: '', analogy: '', formula: '', tables: [] },
        terms: [],
        quizQuestion: {
          question: `What is the primary goal of ${topic} in ${subject}?`,
          options: [
            'To solve the problem cleanly using structured rules',
            'To add unnecessary complexity',
            'To ignore system constraints',
            'None of the above',
          ],
          correctAnswer: 'To solve the problem cleanly using structured rules',
          explanation: `${topic} provides a structured, reliable approach in ${subject}.`,
        },
        animationInstructions: 'Interactive check',
        duration: perSceneSec,
      },
    ],
    summary: `${topic} is a foundational concept in ${subject}.`,
    keyTakeaways: [`Review ${topic} definitions`, `Practice step-by-step traces`],
    source: 'fallback',
  };
}

module.exports = {
  safeParseJson,
  extractTopicsFromMaterial,
  generateQuizQuestions,
  generatePersonalizedExplanation,
  answerAssistantQuestion,
  generateMindMap,
  expandMindMapBranch,
  generateVideoOverview,
};
