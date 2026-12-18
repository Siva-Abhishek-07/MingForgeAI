const TopicMastery = require('../models/TopicMastery');
const QuizAttempt = require('../models/QuizAttempt');
const Misconception = require('../models/Misconception');
const StudyPlan = require('../models/StudyPlan');
const Subject = require('../models/Subject');
const Concept = require('../models/Concept');

const StudyMaterial = require('../models/StudyMaterial');

async function getStudentDashboard(req, res, next) {
  try {
    const userId = req.user._id;

    const materialFilter = req.user.isDemo ? { $or: [{ userId }, { isDemo: true }] } : { userId };
    const subjectFilter = req.user.isDemo ? { $or: [{ userId }, { isDemo: true }] } : { userId };

    const [masteries, quizzes, misconceptions, plan, userMaterials, userSubjects, concepts] = await Promise.all([
      TopicMastery.find({ userId }).populate('subjectId', 'name color').lean(),
      QuizAttempt.find({ userId, status: 'completed' }).sort({ completedAt: -1 }).limit(10).lean(),
      Misconception.find({ userId, status: 'active' }).sort({ priorityScore: -1 }).limit(6).lean(),
      StudyPlan.findOne({ userId }).lean(),
      StudyMaterial.find(materialFilter).lean(),
      Subject.find(subjectFilter).lean(),
      Concept.find({}).lean(),
    ]);

    // Build user-scoped subject map from user's materials, subjects, and masteries
    const subjectMap = new Map();
    for (const s of userSubjects) {
      subjectMap.set(String(s._id), { _id: s._id, name: s.name, examDate: s.examDate });
    }
    for (const m of userMaterials) {
      if (m.subjectId && !subjectMap.has(String(m.subjectId))) {
        subjectMap.set(String(m.subjectId), { _id: m.subjectId, name: m.subjectName });
      }
    }

    const subjectOverview = Array.from(subjectMap.values()).map((subj) => {
      const subjMasteries = masteries.filter(
        (m) => String(m.subjectId?._id || m.subjectId) === String(subj._id)
      );
      const attempted = subjMasteries.filter((m) => m.attempts > 0);
      const overallMastery =
        attempted.length > 0
          ? Math.round(attempted.reduce((acc, m) => acc + m.masteryPercentage, 0) / attempted.length)
          : null;

      let status = 'In Progress';
      if (overallMastery === null) {
        status = 'In Progress';
      } else if (overallMastery >= 75 && attempted.length >= 2) {
        status = 'Mastered';
      } else if (overallMastery >= 50) {
        status = 'In Progress';
      } else {
        status = 'Needs Attention';
      }

      const topicsToImprove = attempted
        .filter((m) => m.masteryPercentage < 70)
        .sort((a, b) => a.masteryPercentage - b.masteryPercentage)
        .slice(0, 3)
        .map((m) => ({
          conceptId: m.conceptId,
          conceptName: m.conceptName,
          masteryPercentage: m.masteryPercentage,
        }));

      return {
        subjectId: subj._id,
        subjectName: subj.name,
        overallMastery,
        attemptedTopicsCount: attempted.length,
        status,
        topicsToImprove,
      };
    });

    const subjects = userSubjects;

    const overallMastery =
      masteries.length > 0
        ? Math.round(masteries.reduce((acc, m) => acc + m.masteryPercentage, 0) / masteries.length)
        : 0;

    const topicsMastered = masteries.filter((m) => m.masteryPercentage >= 75);
    const weakTopics = masteries
      .filter((m) => m.masteryPercentage < 60)
      .sort((a, b) => a.masteryPercentage - b.masteryPercentage);

    // Subject-wise mastery for chart
    const subjectGroup = new Map();
    for (const m of masteries) {
      const sName = m.subjectId?.name || 'General';
      if (!subjectGroup.has(sName)) subjectGroup.set(sName, []);
      subjectGroup.get(sName).push(m.masteryPercentage);
    }
    const subjectMasteryChart = Array.from(subjectGroup.entries()).map(([subject, vals]) => ({
      subject: subject.length > 22 ? subject.slice(0, 20) + '…' : subject,
      fullSubject: subject,
      mastery: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
    }));

    // Weekly quiz performance chart
    const weeklyPerformanceChart = quizzes
      .slice()
      .reverse()
      .map((q, idx) => ({
        label: q.topicName ? q.topicName.slice(0, 14) : `Quiz ${idx + 1}`,
        score: q.scorePercentage,
        date: new Date(q.completedAt || q.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      }));

    // Learning progress over time from TopicMastery histories
    const progressPoints = [];
    for (const m of masteries) {
      for (const h of m.history || []) {
        progressPoints.push({
          date: new Date(h.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          ts: new Date(h.timestamp).getTime(),
          mastery: h.masteryPercentage,
        });
      }
    }
    progressPoints.sort((a, b) => a.ts - b.ts);
    const dateAgg = new Map();
    for (const p of progressPoints) {
      if (!dateAgg.has(p.date)) dateAgg.set(p.date, []);
      dateAgg.get(p.date).push(p.mastery);
    }
    const learningProgressChart = Array.from(dateAgg.entries()).map(([date, vals]) => ({
      date,
      mastery: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
    }));

    // Strong vs weak topics
    const strongVsWeakChart = masteries
      .slice()
      .sort((a, b) => a.masteryPercentage - b.masteryPercentage)
      .slice(0, 8)
      .map((m) => ({
        topic: m.conceptName.length > 18 ? m.conceptName.slice(0, 16) + '…' : m.conceptName,
        mastery: m.masteryPercentage,
        status: m.masteryPercentage >= 70 ? 'Strong' : m.masteryPercentage >= 50 ? 'Developing' : 'Weak',
      }));

    // Today's study plan (Day 1 or uncompleted)
    const todaysTasks = (plan?.tasks || []).filter((t) => t.dayNumber === 1 || !t.completed).slice(0, 4);

    // Upcoming exams (user's independent saved exams; demo fallback only for demo accounts)
    const userExams = (req.user.exams || []).map((ex) => ({
      _id: ex._id,
      subject: ex.subjectName,
      examDate: ex.examDate,
      daysLeft: Math.max(0, Math.ceil((new Date(ex.examDate) - Date.now()) / 86400000)),
      isCustom: true,
    }));

    const subjectExams = req.user.isDemo
      ? subjects
          .filter((s) => s.examDate)
          .map((s) => ({
            subject: s.name,
            examDate: s.examDate,
            daysLeft: Math.max(0, Math.ceil((new Date(s.examDate) - Date.now()) / 86400000)),
            isCustom: false,
          }))
      : [];

    const upcomingExams = (userExams.length > 0 ? userExams : subjectExams).sort(
      (a, b) => a.daysLeft - b.daysLeft
    );

    if (upcomingExams.length === 0 && req.user.examDate) {
      upcomingExams.push({
        subject: (req.user.subjects && req.user.subjects[0]) || 'Upcoming Exam',
        examDate: req.user.examDate,
        daysLeft: Math.max(0, Math.ceil((new Date(req.user.examDate) - Date.now()) / 86400000)),
      });
    }

    // AI Recommendations
    const recommendations = [];
    if (weakTopics.length > 0) {
      recommendations.push({
        type: 'prerequisite_repair',
        title: `Repair "${weakTopics[0].conceptName}" (${weakTopics[0].masteryPercentage}% mastery)`,
        detail: 'Low BKT mastery detected. Fixing this unlocks downstream topics faster.',
      });
    }
    if (misconceptions.length > 0) {
      recommendations.push({
        type: 'misconception',
        title: `Resolve misconception in ${misconceptions[0].conceptName}`,
        detail: `"${misconceptions[0].misconceptionLabel}" occurred ${misconceptions[0].repeatCount}x.`,
      });
    }
    if (todaysTasks.length > 0) {
      recommendations.push({
        type: 'planner',
        title: `Complete today's top priority: ${todaysTasks[0].topicName}`,
        detail: `${todaysTasks[0].durationMinutes} min • Priority ${todaysTasks[0].priorityLevel}`,
      });
    }

    res.json({
      welcomeName: req.user.name,
      overallMastery,
      overallProgress: concepts.length > 0 ? Math.round((topicsMastered.length / Math.max(1, masteries.length)) * 100) : 0,
      topicsMasteredCount: topicsMastered.length,
      totalTrackedTopics: masteries.length,
      weakTopics: weakTopics.slice(0, 5),
      studyStreak: req.user.studyStreak || 1,
      upcomingExams,
      todaysStudyPlan: todaysTasks,
      recentQuizzes: quizzes.slice(0, 5),
      activeMisconceptions: misconceptions,
      recommendations,
      subjectOverview,
      charts: {
        subjectMasteryChart,
        weeklyPerformanceChart,
        learningProgressChart,
        strongVsWeakChart,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getStudentDashboard };
