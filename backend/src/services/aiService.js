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

module.exports = {
  extractTopicsFromMaterial,
  generateQuizQuestions,
  generatePersonalizedExplanation,
  answerAssistantQuestion,
};
