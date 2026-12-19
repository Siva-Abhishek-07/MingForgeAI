const StudyMaterial = require('../models/StudyMaterial');
const Concept = require('../models/Concept');
const { generatePersonalizedExplanation, answerAssistantQuestion, safeParseJson } = require('../services/aiService');
const { tracePrerequisiteGap } = require('../services/prerequisiteService');
const { searchApprovedTextbooks } = require('../services/knowledgeRetrievalService');
const { isAnyAiConfigured, generateWithTimeout } = require('../config/gemini');

async function explainMistake(req, res, next) {
  try {
    const {
      conceptId,
      conceptName,
      questionText,
      studentAnswered,
      correctAnswer,
      misconceptionLabel,
      missingPrerequisiteConcept,
      language = 'English',
    } = req.body;

    if (!conceptName || !studentAnswered || !correctAnswer) {
      return res.status(400).json({ error: 'conceptName, studentAnswered, and correctAnswer are required.' });
    }

    let materialContext = '';
    if (conceptId) {
      const concept = await Concept.findById(conceptId).lean();
      if (concept) {
        const mats = await StudyMaterial.find({ subjectId: concept.subjectId }).limit(2).lean();
        materialContext = mats.map((m) => m.extractedText).join('\n');
      }
    }

    const result = await generatePersonalizedExplanation({
      conceptId,
      conceptName,
      questionText: questionText || `Question on ${conceptName}`,
      studentAnswered,
      correctAnswer,
      misconceptionLabel: misconceptionLabel || `Misconception in ${conceptName}`,
      missingPrerequisiteConcept: missingPrerequisiteConcept || 'Foundational concept',
      language,
      materialContext,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function diagnosePrerequisites(req, res, next) {
  try {
    const { conceptId } = req.body;
    if (!conceptId) {
      return res.status(400).json({ error: 'conceptId is required.' });
    }

    const trace = await tracePrerequisiteGap(req.user._id, conceptId);
    if (!trace) {
      return res.status(404).json({ error: 'Concept not found in knowledge graph.' });
    }

    res.json({ trace });
  } catch (err) {
    next(err);
  }
}

async function chatAssistant(req, res, next) {
  try {
    const { question, topic = '', language = 'English' } = req.body || {};
    if (!question || !String(question).trim()) {
      return res.status(400).json({ error: 'question is required.' });
    }

    const mats = await StudyMaterial.find({
      $or: [{ userId: req.user._id }, { isDemo: true }],
    })
      .limit(2)
      .lean();
    const materialContext = mats.map((m) => m.extractedText).join('\n');

    const result = await answerAssistantQuestion({
      question: String(question).trim(),
      topic: String(topic || '').trim(),
      language,
      materialContext,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function generateExamPrepPack(req, res, next) {
  try {
    const { subject = '', topic = '', language = 'English' } = req.body || {};
    const cleanTopic = String(topic || '').trim();
    const cleanSubject = String(subject || '').trim();
    if (!cleanTopic) {
      return res.status(400).json({ error: 'topic is required.' });
    }

    const [mats, knowledge] = await Promise.all([
      StudyMaterial.find({
        userId: req.user._id,
        ...(cleanSubject ? { subjectName: new RegExp(cleanSubject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } : {}),
      })
        .limit(2)
        .lean(),
      searchApprovedTextbooks({
        subject: cleanSubject || 'General',
        topic: cleanTopic,
        subtopic: cleanTopic,
        limit: 5,
      }).catch(() => ({ verificationStatus: 'Not Verified', passages: [], matchedBook: null })),
    ]);

    const materialContext = mats.map((m) => String(m.extractedText || '').slice(0, 2500)).join('\n\n');
    const textbookContext = (knowledge.passages || [])
      .map((p, idx) => `[P${idx + 1} | ${p.bookTitle}, p.${p.pageNumber}]: ${String(p.excerpt || '').slice(0, 550)}`)
      .join('\n\n');

    let pack = null;
    if (isAnyAiConfigured()) {
      try {
        const prompt = `You are MindForge AI's University Subjective Exam Tutor.
Generate a structured, exam-ready study pack (NOT a chat message) in ${language} for:
- Subject: ${cleanSubject || 'General'}
- Topic: ${cleanTopic}

${textbookContext ? `APPROVED TEXTBOOK PASSAGES (USE AS PRIMARY SOURCE):\n${textbookContext}\n` : ''}
${materialContext ? `STUDENT STUDY MATERIAL EXCERPTS:\n${materialContext}\n` : ''}

RULES:
- Write in clear, beginner-friendly English (or ${language}) suitable for writing university subjective exams.
- Wrap important exam keywords in **bold** inside stepByStepExplanation.
- Never invent page numbers or textbook quotes.

Return ONLY valid JSON:
{
  "twoMarkAnswer": "Crisp 2-3 sentence formal definition + rule/formula for 2-mark questions",
  "stepByStepExplanation": "Detailed beginner-friendly explanation with **bold** exam keywords",
  "examKeywords": ["keyword 1", "keyword 2", "keyword 3", "keyword 4", "keyword 5"],
  "diagramToDraw": {
    "title": "Neat labelled diagram title (or 'No diagram required' if purely theoretical)",
    "componentsToLabel": ["Component 1", "Component 2", "Component 3"],
    "drawingSteps": ["Step 1", "Step 2", "Step 3"]
  },
  "tenMarkAnswerOutline": {
    "introduction": "2-sentence exam introduction",
    "headings": [
      { "heading": "1. Core Concept / Architecture", "points": ["Point A", "Point B"] },
      { "heading": "2. Working Mechanism / Rules", "points": ["Point C", "Point D"] },
      { "heading": "3. Advantages & Applications", "points": ["Point E", "Point F"] }
    ],
    "workedExample": "Concrete step-by-step example to write in the exam",
    "conclusion": "1-2 sentence exam conclusion"
  },
  "commonMistakes": ["Mistake 1 to avoid", "Mistake 2 to avoid"]
}`;

        const response = await generateWithTimeout({
          contents: prompt,
          config: { responseMimeType: 'application/json' },
          timeoutMs: 35000,
        });
        const parsed = safeParseJson(response.text);
        if (parsed && parsed.twoMarkAnswer) {
          pack = parsed;
        }
      } catch (err) {
        console.warn('Exam prep pack AI fallback:', err.message);
      }
    }

    if (!pack) {
      pack = {
        twoMarkAnswer: `${cleanTopic} is a core concept in ${cleanSubject || 'the syllabus'} that defines how key components interact under standard rules.`,
        stepByStepExplanation: `In ${cleanSubject || 'this subject'}, **${cleanTopic}** addresses a foundational problem by applying structured rules step by step. Review your uploaded notes or textbook passages to fill in exact notation.`,
        examKeywords: [cleanTopic, 'Definition', 'Working Principle', 'Example', 'Applications'],
        diagramToDraw: {
          title: `Block / Conceptual Diagram of ${cleanTopic}`,
          componentsToLabel: ['Input', 'Core Mechanism', 'Output'],
          drawingSteps: ['Draw labelled blocks with clear arrows', 'Highlight key states or formulas'],
        },
        tenMarkAnswerOutline: {
          introduction: `Introduce ${cleanTopic} and state why it is needed in ${cleanSubject || 'the course'}.`,
          headings: [
            { heading: '1. Formal Definition & Prerequisites', points: ['State standard textbook definition', 'List preconditions'] },
            { heading: '2. Detailed Working & Rules', points: ['Explain step-by-step execution', 'Draw and label the diagram'] },
            { heading: '3. Applications & Advantages', points: ['Provide 2 real-world uses', 'Summarize pros/cons'] },
          ],
          workedExample: `Write one complete worked example demonstrating ${cleanTopic} from input to final result.`,
          conclusion: `Summarize how ${cleanTopic} improves correctness and efficiency.`,
        },
        commonMistakes: ['Skipping the labelled diagram in 10-mark answers', 'Writing vague definitions without key technical terms'],
      };
    }

    res.json({
      subject: cleanSubject || 'General',
      topic: cleanTopic,
      language,
      verificationStatus: knowledge.verificationStatus || 'Not Verified',
      matchedBook: knowledge.matchedBook || null,
      pages: [...new Set((knowledge.passages || []).map((p) => p.pageNumber).filter(Boolean))],
      pack,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  explainMistake,
  diagnosePrerequisites,
  chatAssistant,
  generateExamPrepPack,
};
