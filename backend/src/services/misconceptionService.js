const Misconception = require('../models/Misconception');

/**
 * Records or escalates a misconception when a student answers incorrectly.
 * Repeated mistakes and high-confidence errors increase priorityScore.
 */
async function recordMisconception({
  userId,
  subjectId,
  conceptId,
  conceptName,
  questionId,
  selectedAnswer,
  correctAnswer,
  misconceptionLabel,
  confidenceLevel,
}) {
  const cleanLabel =
    misconceptionLabel && misconceptionLabel.trim()
      ? misconceptionLabel.trim()
      : `Conceptual confusion on ${conceptName}`;

  let existing = await Misconception.findOne({
    userId,
    conceptId,
    misconceptionLabel: cleanLabel,
  });

  const confidenceWeight = confidenceLevel >= 4 ? 2 : confidenceLevel === 3 ? 1.5 : 1;

  if (existing) {
    existing.repeatCount += 1;
    existing.confidenceLevel = confidenceLevel;
    existing.selectedAnswer = selectedAnswer;
    existing.correctAnswer = correctAnswer;
    existing.questionId = questionId || existing.questionId;
    existing.priorityScore = Number((existing.repeatCount * confidenceWeight * 1.5).toFixed(2));
    existing.status = 'active';
    existing.lastOccurredAt = new Date();
    await existing.save();
    return existing;
  }

  const created = await Misconception.create({
    userId,
    subjectId,
    conceptId,
    conceptName,
    questionId,
    selectedAnswer,
    correctAnswer,
    misconceptionLabel: cleanLabel,
    confidenceLevel,
    repeatCount: 1,
    priorityScore: Number((1 * confidenceWeight * 1.5).toFixed(2)),
    status: 'active',
    lastOccurredAt: new Date(),
  });

  return created;
}

async function resolveConceptMisconceptions(userId, conceptId) {
  await Misconception.updateMany(
    { userId, conceptId, status: 'active' },
    { $set: { status: 'resolved' } }
  );
}

module.exports = {
  recordMisconception,
  resolveConceptMisconceptions,
};
