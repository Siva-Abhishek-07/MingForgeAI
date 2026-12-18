const crypto = require('crypto');
const { getGeminiClient, getGeminiModel, isGeminiConfigured, generateWithTimeout } = require('../config/gemini');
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
  lockedTextbooks = [],
}) {
  const client = getGeminiClient();
  const contextSnippet = (materialText || '').slice(0, 3500);
  const bookRule =
    lockedTextbooks.length > 0
      ? `STRICT TEXTBOOK MODE: Generate questions ONLY from these locked textbooks: ${lockedTextbooks.map((b) => b.title).join(', ')}. Every sourceCitation MUST name the exact textbook and page number.`
      : '';

  if (client) {
    try {
      const prompt = `Generate ${count} ${difficulty} MCQs for ${subjectName} (${conceptName}).
${bookRule}
${contextSnippet ? `Textbook & Syllabus Context:\n${contextSnippet}` : 'Use standard curriculum.'}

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
    "sourceCitation": "Textbook Title, p. X"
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

function buildFallbackFlowchart(question, topic) {
  const label = String(topic || question || 'Concept')
    .replace(/["`<>]/g, '')
    .trim()
    .slice(0, 38);
  return {
    type: 'mermaid',
    caption: `Concept Flowchart: ${label}`,
    code: `flowchart TD
  A["Question: ${label}"] --> B["1. Identify Core Principle"]
  B --> C["2. Check Textbook Definition"]
  C --> D["3. Trace Example & Edge Case"]
  D --> E["4. Apply to Exam Problem"]`,
  };
}

async function answerAssistantQuestion({
  question,
  topic = '',
  language = 'English',
  materialContext = '',
  strictMode = true,
  lockedTextbooks = [],
  figures = [],
  citations = [],
}) {
  const client = getGeminiClient();
  const hasMaterial = Boolean(materialContext && materialContext.trim().length > 30);
  const bookNames = lockedTextbooks.map((b) => b.title).join(', ');
  const strictInstruction =
    strictMode && lockedTextbooks.length > 0
      ? `STRICT TEXTBOOK GROUNDING IS ON. You MUST answer ONLY using the provided textbook excerpts from: ${bookNames}. Cite [Textbook Title, p. X] in your answer. If the excerpts do not cover the question, state clearly that it is outside the 2 selected textbooks.`
      : '';

  if (client) {
    try {
      const prompt = `You are MindForge AI's Study Assistant. Answer the student's question accurately and concisely in ${language}.
${strictInstruction}
${topic ? `Topic: ${topic}` : ''}
${hasMaterial ? `Approved Textbook & Syllabus Excerpts:\n${materialContext.slice(0, 3500)}` : ''}

Student's question: ${question}

Also generate a clean Mermaid flowchart ("flowchart TD" or "graph LR", max 7 nodes, quote node labels with parentheses/special chars like A["Step (1)"]) that visually explains the concept or process in the question.

Return ONLY valid JSON:
{
  "answer": "Clear direct answer with [Book, p. X] citations if applicable",
  "example": "A brief helpful example (optional, or empty string)",
  "diagram": {
    "type": "mermaid",
    "caption": "Short title for the flowchart",
    "code": "flowchart TD\\n  A[\\"Start\\"] --> B[\\"Step 1\\"]"
  }
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 14000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && parsed.answer) {
        const diagram =
          parsed.diagram && parsed.diagram.code
            ? {
                type: 'mermaid',
                caption: parsed.diagram.caption || `Flowchart: ${topic || 'Concept'}`,
                code: String(parsed.diagram.code).replace(/\\n/g, '\n'),
              }
            : buildFallbackFlowchart(question, topic);

        return {
          answer: parsed.answer,
          example: parsed.example || '',
          diagram,
          figures,
          citations,
          lockedTextbooks,
          strictMode,
          source: 'gemini',
        };
      }
    } catch (err) {
      console.warn('Gemini assistant chat failed:', err.message);
    }
  }

  return {
    answer: hasMaterial
      ? `Based on your locked textbook${lockedTextbooks.length ? ` (${bookNames})` : ''}: ${materialContext.slice(0, 420)}...`
      : `Unable to reach live AI right now to answer "${question}". Please try again shortly.`,
    example: '',
    diagram: buildFallbackFlowchart(question, topic),
    figures,
    citations,
    lockedTextbooks,
    strictMode,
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

async function generateVideoOverview({ subject, topic, level = 'Intermediate', durationMinutes = 2, language = 'English' }) {
  const sceneCount = durationMinutes >= 5 ? 8 : durationMinutes >= 3 ? 6 : durationMinutes >= 2 ? 5 : 4;
  const totalSeconds = durationMinutes * 60;
  const perSceneSec = Math.max(10, Math.round(totalSeconds / sceneCount));
  const allowedTypes = ['intro', 'flow', 'phases', 'comparison', 'timeline', 'summary'];

  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = `Create a structured educational animated video script in ${language} for:
- Subject: ${subject}
- Topic: ${topic}
- Level: ${level}
- Target Duration: ${durationMinutes} minute(s) (${sceneCount} scenes)

Return ONLY valid JSON:
{
  "title": "...",
  "introduction": "...",
  "objectives": ["...", "..."],
  "scenes": [
    {
      "sceneTitle": "...",
      "narration": "Clear spoken explanation for ${language} narration",
      "captions": "Concise on-screen caption",
      "visualType": "intro | flow | phases | comparison | timeline | summary",
      "visualData": {
        "nodes": ["Step 1", "Step 2", "Step 3"],
        "highlight": "Key concept to emphasize",
        "definition": "Important definition or formula"
      },
      "animationInstructions": "Brief visual motion cue",
      "duration": ${perSceneSec}
    }
  ],
  "summary": "...",
  "keyTakeaways": ["...", "..."]
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 22000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        const scenes = parsed.scenes.slice(0, 10).map((s, idx) => ({
          sceneTitle: String(s.sceneTitle || `Scene ${idx + 1}`),
          narration: String(s.narration || s.captions || ''),
          captions: String(s.captions || s.narration || ''),
          visualType: allowedTypes.includes(s.visualType) ? s.visualType : 'flow',
          visualData: {
            nodes: Array.isArray(s.visualData?.nodes) ? s.visualData.nodes.map(String).slice(0, 5) : [topic],
            highlight: String(s.visualData?.highlight || s.sceneTitle || topic),
            definition: String(s.visualData?.definition || ''),
          },
          animationInstructions: String(s.animationInstructions || 'Step-by-step reveal'),
          duration: Math.min(60, Math.max(8, Number(s.duration) || perSceneSec)),
        }));

        return {
          title: String(parsed.title || `${topic} — Visual Overview`),
          introduction: String(parsed.introduction || ''),
          objectives: Array.isArray(parsed.objectives) ? parsed.objectives.map(String).slice(0, 4) : [],
          scenes,
          summary: String(parsed.summary || ''),
          keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways.map(String).slice(0, 5) : [],
          source: 'gemini',
        };
      }
    } catch (err) {
      console.warn('Gemini video overview generation failed:', err.message);
    }
  }

  return {
    title: `${topic} — Animated Overview`,
    introduction: `A ${level}-level visual walkthrough of ${topic} in ${subject}.`,
    objectives: [`Understand core mechanics of ${topic}`, `Identify key exam takeaways`],
    scenes: [
      {
        sceneTitle: `Introduction to ${topic}`,
        narration: `Welcome! Today we explore ${topic} in ${subject} at the ${level} level.`,
        captions: `Introduction to ${topic} (${subject})`,
        visualType: 'intro',
        visualData: { nodes: [subject, topic, level], highlight: topic, definition: `Core concept in ${subject}` },
        animationInstructions: 'Fade in central concept',
        duration: perSceneSec,
      },
      {
        sceneTitle: 'Step-by-Step Mechanism',
        narration: `${topic} operates through structured stages where each step preserves key invariants.`,
        captions: 'How the mechanism flows step by step',
        visualType: 'flow',
        visualData: { nodes: ['Input / State', 'Core Operation', 'Verified Output'], highlight: 'Core Operation', definition: '' },
        animationInstructions: 'Sequential node highlight',
        duration: perSceneSec,
      },
      {
        sceneTitle: 'Key Phases & Timeline',
        narration: `Notice how the phases transition in order without violating constraints.`,
        captions: 'Phase progression and constraints',
        visualType: 'timeline',
        visualData: { nodes: ['Phase 1: Setup', 'Phase 2: Execution', 'Phase 3: Completion'], highlight: 'Phase 2: Execution', definition: '' },
        animationInstructions: 'Timeline progression',
        duration: perSceneSec,
      },
      {
        sceneTitle: 'Summary & Exam Takeaways',
        narration: `To summarize ${topic}, focus on its core rule, edge cases, and real-world applications.`,
        captions: `Key exam takeaways for ${topic}`,
        visualType: 'summary',
        visualData: { nodes: ['Core Definition', 'Key Invariant', 'Exam Edge Cases'], highlight: 'Key Invariant', definition: '' },
        animationInstructions: 'Summary card reveal',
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
