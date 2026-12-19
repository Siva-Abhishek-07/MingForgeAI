const StudyMaterial = require('../models/StudyMaterial');
const Concept = require('../models/Concept');
const ExtractedDiagram = require('../models/ExtractedDiagram');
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

async function generateDiagramDrill(req, res, next) {
  try {
    const {
      subject = '',
      topic = '',
      diagramId = null,
      diagramTitle = '',
      componentsToLabel = [],
      caption = '',
    } = req.body || {};

    let diagramDoc = null;
    if (diagramId) {
      diagramDoc = await ExtractedDiagram.findById(diagramId).lean().catch(() => null);
    }

    const cleanTopic = String(topic || diagramDoc?.caption || diagramTitle || '').trim();
    const cleanSubject = String(subject || diagramDoc?.subject || '').trim();
    if (!cleanTopic && (!Array.isArray(componentsToLabel) || componentsToLabel.length === 0)) {
      return res.status(400).json({ error: 'topic or diagramId is required.' });
    }

    const textbookContext = diagramDoc
      ? `Book: ${diagramDoc.bookTitle} (${diagramDoc.edition || ''}), Page ${diagramDoc.pageNumber}\nCaption: ${diagramDoc.caption || ''}\nExplanation: ${diagramDoc.componentExplanation || ''}`
      : '';

    let items = [];
    if (isAnyAiConfigured()) {
      try {
        const prompt = `You are MindForge AI's University Exam Diagram Drill Creator.
Create a "Label the Diagram" exam practice drill for:
- Subject: ${cleanSubject || 'General'}
- Topic / Diagram: ${diagramTitle || cleanTopic}
${Array.isArray(componentsToLabel) && componentsToLabel.length > 0 ? `- Known Components: ${componentsToLabel.join(', ')}` : ''}
${caption ? `- Caption: ${caption}` : ''}
${textbookContext ? `\nTEXTBOOK DIAGRAM CONTEXT:\n${textbookContext}` : ''}

Return 4 to 6 essential components that a student MUST label correctly on this diagram in a university exam.
For each component, give:
- "label": Exact short technical component name (1-4 words)
- "clue": Clear function & position clue WITHOUT giving away the label word itself (1 sentence)
- "hint": A short 3-6 word memory hint

Return ONLY valid JSON:
{
  "diagramTitle": "Clear exam diagram title",
  "items": [
    { "label": "Component Name", "clue": "Where it sits and what it does in the diagram", "hint": "Short memory cue" }
  ]
}`;
        const response = await generateWithTimeout({
          contents: prompt,
          config: { responseMimeType: 'application/json' },
          timeoutMs: 25000,
        });
        const parsed = safeParseJson(response.text);
        if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
          items = parsed.items
            .slice(0, 6)
            .filter((it) => it && it.label && it.clue)
            .map((it, idx) => ({
              id: `lbl-${idx + 1}`,
              label: String(it.label).trim(),
              clue: String(it.clue).trim(),
              hint: String(it.hint || '').trim(),
            }));
        }
      } catch (err) {
        console.warn('Diagram drill AI fallback:', err.message);
      }
    }

    if (items.length === 0) {
      const baseComps =
        Array.isArray(componentsToLabel) && componentsToLabel.length > 0
          ? componentsToLabel.slice(0, 5)
          : ['Input / Source', 'Core Processing Unit', 'Control / Feedback Path', 'Output Stage'];
      items = baseComps.map((c, idx) => ({
        id: `lbl-${idx + 1}`,
        label: String(c).trim(),
        clue: `Component #${idx + 1} in the ${diagramTitle || cleanTopic} diagram.`,
        hint: `Starts with "${String(c).trim().charAt(0).toUpperCase()}"`,
      }));
    }

    const scrambledLabels = items
      .map((it) => it.label)
      .sort(() => Math.random() - 0.5);

    res.json({
      diagramTitle: diagramTitle || diagramDoc?.caption || `${cleanTopic} — Labelled Diagram Drill`,
      diagramImageUrl: diagramDoc ? `/textbook-library/diagrams/${diagramDoc._id}/image` : '',
      bookReference: diagramDoc
        ? `${diagramDoc.bookTitle}${diagramDoc.edition ? ` (${diagramDoc.edition})` : ''} • Page ${diagramDoc.pageNumber}`
        : '',
      items,
      scrambledLabels,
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
  generateDiagramDrill,
};
