const StudyMaterial = require('../models/StudyMaterial');
const Concept = require('../models/Concept');
const { generatePersonalizedExplanation, answerAssistantQuestion } = require('../services/aiService');
const { tracePrerequisiteGap } = require('../services/prerequisiteService');
const { retrieveTextbookContext } = require('../services/textbookService');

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
    let figures = [];
    let citations = [];
    if (conceptId) {
      const concept = await Concept.findById(conceptId).lean();
      if (concept) {
        const retrieved = await retrieveTextbookContext({
          userId: req.user._id,
          subjectId: concept.subjectId,
          query: `${conceptName} ${misconceptionLabel || ''}`,
          strictMode: true,
        });
        materialContext = retrieved.contextText;
        figures = retrieved.figures;
        citations = retrieved.citations;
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

    res.json({ ...result, figures, citations });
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
    const { question, topic = '', language = 'English', subjectId = '', strictMode = true } = req.body || {};
    if (!question || !String(question).trim()) {
      return res.status(400).json({ error: 'question is required.' });
    }

    const retrieved = await retrieveTextbookContext({
      userId: req.user._id,
      subjectId: subjectId || undefined,
      query: `${topic} ${question}`,
      strictMode: Boolean(strictMode),
    });

    const result = await answerAssistantQuestion({
      question: String(question).trim(),
      topic: String(topic || '').trim(),
      language,
      materialContext: retrieved.contextText,
      strictMode: Boolean(strictMode),
      lockedTextbooks: retrieved.lockedTextbooks,
      figures: retrieved.figures,
      citations: retrieved.citations,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  explainMistake,
  diagnosePrerequisites,
  chatAssistant,
};
