const User = require('../models/User');
const TopicMastery = require('../models/TopicMastery');
const Misconception = require('../models/Misconception');
const QuizAttempt = require('../models/QuizAttempt');
const TeacherApproval = require('../models/TeacherApproval');
const Explanation = require('../models/Explanation');

async function getStudents(req, res, next) {
  try {
    const students = await User.find({ role: 'student' }).select('-passwordHash').lean();
    const enriched = await Promise.all(
      students.map(async (s) => {
        const [masteries, misconceptions, quizzes] = await Promise.all([
          TopicMastery.find({ userId: s._id }).lean(),
          Misconception.find({ userId: s._id, status: 'active' }).lean(),
          QuizAttempt.find({ userId: s._id, status: 'completed' }).lean(),
        ]);

        const avgMastery =
          masteries.length > 0
            ? Math.round(masteries.reduce((acc, m) => acc + m.masteryPercentage, 0) / masteries.length)
            : 0;
        const weakTopics = masteries.filter((m) => m.masteryPercentage < 60).map((m) => m.conceptName);

        return {
          ...s,
          avgMastery,
          quizzesCompleted: quizzes.length,
          activeMisconceptions: misconceptions.length,
          weakTopics,
        };
      })
    );

    res.json({ students: enriched });
  } catch (err) {
    next(err);
  }
}

async function getAnalytics(req, res, next) {
  try {
    const [misconceptions, approvals, explanations, masteries] = await Promise.all([
      Misconception.find({}).sort({ priorityScore: -1 }).limit(20).lean(),
      TeacherApproval.find({}).sort({ createdAt: -1 }).lean(),
      Explanation.find({}).sort({ hitCount: -1 }).limit(15).lean(),
      TopicMastery.find({}).lean(),
    ]);

    // Aggregate weakest concepts across all students
    const conceptStats = new Map();
    for (const m of masteries) {
      if (!conceptStats.has(m.conceptName)) {
        conceptStats.set(m.conceptName, { conceptName: m.conceptName, sum: 0, count: 0 });
      }
      const entry = conceptStats.get(m.conceptName);
      entry.sum += m.masteryPercentage;
      entry.count += 1;
    }

    const weakConceptsSummary = Array.from(conceptStats.values())
      .map((c) => ({
        conceptName: c.conceptName,
        avgMastery: Math.round(c.sum / c.count),
        studentCount: c.count,
      }))
      .sort((a, b) => a.avgMastery - b.avgMastery);

    res.json({
      commonMisconceptions: misconceptions,
      approvals,
      explanations,
      weakConceptsSummary,
    });
  } catch (err) {
    next(err);
  }
}

async function reviewApproval(req, res, next) {
  try {
    const { status, correctedMisconception, reviewerNotes } = req.body;
    if (status && !['pending', 'approved', 'corrected', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid approval status.' });
    }
    const item = await TeacherApproval.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Approval item not found.' });

    if (status) item.status = status;
    if (correctedMisconception !== undefined) item.correctedMisconception = correctedMisconception;
    if (reviewerNotes !== undefined) item.reviewerNotes = reviewerNotes;
    item.reviewedBy = req.user._id;
    await item.save();

    res.json({ approval: item });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getStudents,
  getAnalytics,
  reviewApproval,
};
