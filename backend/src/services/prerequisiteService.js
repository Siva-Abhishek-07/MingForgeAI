const Concept = require('../models/Concept');
const TopicMastery = require('../models/TopicMastery');
const Question = require('../models/Question');

/**
 * Traverses the prerequisite concept DAG backwards from targetConceptId
 * to build the full prerequisite chain and locate the earliest missing/weak concept.
 */
async function tracePrerequisiteGap(userId, targetConceptId) {
  const allConcepts = await Concept.find({}).lean();
  const conceptMap = new Map(allConcepts.map((c) => [String(c._id), c]));

  const target = conceptMap.get(String(targetConceptId));
  if (!target) {
    return null;
  }

  const masteries = await TopicMastery.find({ userId }).lean();
  const masteryMap = new Map(masteries.map((m) => [String(m.conceptId), m]));

  // BFS backwards through prerequisites to collect ancestor chain
  const visited = new Set([String(target._id)]);
  const queue = [...(target.prerequisites || []).map(String)];
  const ancestors = [];

  while (queue.length > 0) {
    const cid = queue.shift();
    if (visited.has(cid)) continue;
    visited.add(cid);
    const node = conceptMap.get(cid);
    if (node) {
      ancestors.push(node);
      for (const pid of node.prerequisites || []) {
        if (!visited.has(String(pid))) {
          queue.push(String(pid));
        }
      }
    }
  }

  // Sort from foundational (lowest level) to advanced (highest level)
  ancestors.sort((a, b) => (a.level || 0) - (b.level || 0));

  const chain = [...ancestors, target].map((node) => {
    const m = masteryMap.get(String(node._id));
    const masteryPct = m ? m.masteryPercentage : 25;
    const attempts = m ? m.attempts : 0;
    return {
      conceptId: node._id,
      name: node.name,
      level: node.level || 0,
      masteryPercentage: masteryPct,
      attempts,
      isWeak: masteryPct < 60,
      isTarget: String(node._id) === String(target._id),
    };
  });

  // Earliest weak prerequisite (excluding target unless no prerequisite is weak)
  const weakPrereq = chain.find((c) => !c.isTarget && c.masteryPercentage < 60);
  const rootGap = weakPrereq || chain[0];

  // Fetch diagnostic questions for the weak prerequisites (or rootGap)
  const prereqIds = chain.filter((c) => !c.isTarget).map((c) => c.conceptId);
  let diagnosticQuestions = [];
  if (prereqIds.length > 0) {
    diagnosticQuestions = await Question.find({
      conceptId: { $in: prereqIds },
    })
      .limit(3)
      .lean();
  }

  const rootCauseExplanation = weakPrereq
    ? `Your struggle in "${target.name}" traces back to an unmastered prerequisite: "${weakPrereq.name}" (${weakPrereq.masteryPercentage}% mastery). Mastering "${weakPrereq.name}" first will unlock "${target.name}".`
    : `Your foundational prerequisites for "${target.name}" are above threshold, so the gap is directly within "${target.name}" itself.`;

  return {
    targetConcept: {
      conceptId: target._id,
      name: target.name,
    },
    chain,
    rootGap,
    hasUpstreamGap: Boolean(weakPrereq),
    rootCauseExplanation,
    recommendation: weakPrereq
      ? `Study "${weakPrereq.name}" first before attempting more "${target.name}" problems.`
      : `Focus on targeted practice in "${target.name}".`,
    diagnosticQuestions,
  };
}

module.exports = {
  tracePrerequisiteGap,
};
