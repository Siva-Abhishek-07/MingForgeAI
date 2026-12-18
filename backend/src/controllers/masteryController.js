const TopicMastery = require('../models/TopicMastery');
const Concept = require('../models/Concept');
const Subject = require('../models/Subject');
const Misconception = require('../models/Misconception');

async function getMastery(req, res, next) {
  try {
    const [masteries, misconceptions] = await Promise.all([
      TopicMastery.find({ userId: req.user._id }).populate('subjectId', 'name color').lean(),
      Misconception.find({ userId: req.user._id, status: 'active' }).sort({ priorityScore: -1 }).lean(),
    ]);
    res.json({ masteries, misconceptions });
  } catch (err) {
    next(err);
  }
}

async function getMasteryBySubject(req, res, next) {
  try {
    const masteries = await TopicMastery.find({
      userId: req.user._id,
      subjectId: req.params.subjectId,
    }).lean();
    res.json({ masteries });
  } catch (err) {
    next(err);
  }
}

async function getConceptGraph(req, res, next) {
  try {
    const subjectFilter = req.user.isDemo
      ? { $or: [{ userId: req.user._id }, { isDemo: true }] }
      : { userId: req.user._id };
    const [subjects, concepts, masteries] = await Promise.all([
      Subject.find(subjectFilter).lean(),
      Concept.find({}).sort({ level: 1 }).lean(),
      TopicMastery.find({ userId: req.user._id }).lean(),
    ]);

    const allowedSubjectIds = new Set(subjects.map((s) => String(s._id)));
    const masteryMap = new Map(masteries.map((m) => [String(m.conceptId), m]));

    const nodes = concepts
      .filter((c) => allowedSubjectIds.has(String(c.subjectId)))
      .map((c) => {
        const m = masteryMap.get(String(c._id));
        return {
          ...c,
          masteryPercentage: m ? m.masteryPercentage : 25,
          attempts: m ? m.attempts : 0,
          pL: m ? m.pL : 0.25,
        };
      });

    res.json({ subjects, nodes });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getMastery,
  getMasteryBySubject,
  getConceptGraph,
};
