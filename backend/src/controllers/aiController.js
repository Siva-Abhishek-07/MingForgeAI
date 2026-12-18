const StudyMaterial = require('../models/StudyMaterial');
const Concept = require('../models/Concept');
const { generatePersonalizedExplanation, answerAssistantQuestion } = require('../services/aiService');
const { tracePrerequisiteGap } = require('../services/prerequisiteService');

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

module.exports = {
  explainMistake,
  diagnosePrerequisites,
  chatAssistant,
};
