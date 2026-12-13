const TopicMastery = require('../models/TopicMastery');
const Concept = require('../models/Concept');

/**
 * Bayesian Knowledge Tracing (BKT) update.
 *
 * Correct-answer posterior:
 *   P(L | correct) = P(L)(1 - s) / [P(L)(1 - s) + (1 - P(L))g]
 *
 * Incorrect-answer posterior:
 *   P(L | incorrect) = P(L)s / [P(L)s + (1 - P(L))(1 - g)]
 *
 * Learning transition:
 *   P(L_next) = P(L | obs) + (1 - P(L | obs)) * P(T)
 *
 * Confidence (1..5) modulates the effective learning transition so a low-confidence
 * correct guess does not falsely inflate mastery, and a high-confidence error
 * signals a deeper misconception.
 */
function computeBktUpdate({ pL, pT = 0.18, pS = 0.12, pG = 0.25, isCorrect, confidence = 3 }) {
  const prior = Math.min(0.99, Math.max(0.01, pL));
  const slip = Math.min(0.45, Math.max(0.02, pS));
  const guess = Math.min(0.45, Math.max(0.05, pG));
  const learn = Math.min(0.5, Math.max(0.05, pT));

  let posterior;
  if (isCorrect) {
    const num = prior * (1 - slip);
    const den = num + (1 - prior) * guess;
    posterior = den > 0 ? num / den : prior;
  } else {
    const num = prior * slip;
    const den = num + (1 - prior) * (1 - guess);
    posterior = den > 0 ? num / den : prior;
  }

  // Confidence adjustment (1-5)
  let effectiveLearn = learn;
  if (isCorrect) {
    if (confidence <= 2) {
      // Low confidence correct answer -> likely guess, dampen transition
      effectiveLearn = learn * 0.45;
      posterior = prior + (posterior - prior) * 0.55;
    } else if (confidence >= 4) {
      // High confidence correct answer -> solid reinforcement
      effectiveLearn = Math.min(0.4, learn * 1.15);
    }
  } else {
    if (confidence >= 4) {
      // High confidence wrong answer -> entrenched misconception
      effectiveLearn = learn * 0.3;
      posterior = Math.max(0.02, posterior * 0.85);
    } else {
      effectiveLearn = learn * 0.6;
    }
  }

  let nextPL = posterior + (1 - posterior) * effectiveLearn;

  // Guard: never treat a single correct answer from low prior as instant mastery
  if (isCorrect && prior < 0.4 && nextPL > 0.72) {
    nextPL = 0.72;
  }

  nextPL = Math.min(0.98, Math.max(0.02, Number(nextPL.toFixed(4))));
  const masteryPercentage = Math.round(nextPL * 100);

  return {
    prior,
    posterior: Number(posterior.toFixed(4)),
    nextPL,
    masteryPercentage,
  };
}

async function updateTopicMastery({ userId, subjectId, conceptId, isCorrect, confidence = 3 }) {
  const concept = await Concept.findById(conceptId);
  if (!concept) {
    throw new Error('Concept not found for BKT update');
  }

  let record = await TopicMastery.findOne({ userId, conceptId });
  if (!record) {
    record = new TopicMastery({
      userId,
      subjectId,
      conceptId,
      conceptName: concept.name,
      pL: 0.25,
      pT: 0.18,
      pS: 0.12,
      pG: 0.25,
      masteryPercentage: 25,
      attempts: 0,
      correctCount: 0,
      history: [],
    });
  }

  const masteryBefore = record.masteryPercentage;
  const result = computeBktUpdate({
    pL: record.pL,
    pT: record.pT,
    pS: record.pS,
    pG: record.pG,
    isCorrect,
    confidence,
  });

  record.pL = result.nextPL;
  record.masteryPercentage = result.masteryPercentage;
  record.attempts += 1;
  if (isCorrect) record.correctCount += 1;
  record.lastConfidence = confidence;
  record.lastPracticedAt = new Date();
  record.history.push({
    masteryPercentage: result.masteryPercentage,
    isCorrect,
    confidence,
    timestamp: new Date(),
  });

  await record.save();

  return {
    record,
    masteryBefore,
    masteryAfter: result.masteryPercentage,
    bktDetails: result,
  };
}

module.exports = {
  computeBktUpdate,
  updateTopicMastery,
};
