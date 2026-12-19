const TopicMastery = require('../models/TopicMastery');
const QuizAttempt = require('../models/QuizAttempt');
const Misconception = require('../models/Misconception');
const StudyPlan = require('../models/StudyPlan');
const Subject = require('../models/Subject');
const Concept = require('../models/Concept');

const StudyMaterial = require('../models/StudyMaterial');
const Syllabus = require('../models/Syllabus');

async function getStudentDashboard(req, res, next) {
  try {
    const userId = req.user._id;

    const materialFilter = req.user.isDemo ? { $or: [{ userId }, { isDemo: true }] } : { userId };
    const subjectFilter = req.user.isDemo ? { $or: [{ userId }, { isDemo: true }] } : { userId };

    const [masteries, quizzes, misconceptions, plan, userMaterials, userSyllabi, userSubjects, concepts] = await Promise.all([
      TopicMastery.find({ userId }).populate('subjectId', 'name color').lean(),
      QuizAttempt.find({ userId, status: 'completed' }).sort({ completedAt: -1 }).limit(10).lean(),
      Misconception.find({ userId, status: 'active' }).sort({ priorityScore: -1 }).limit(6).lean(),
      StudyPlan.findOne({ userId }).lean(),
      StudyMaterial.find(materialFilter).lean(),
      req.user.isDemo ? Promise.resolve([]) : Syllabus.find({ userId }).select('subjectId').lean(),
      Subject.find(subjectFilter).lean(),
      Concept.find({}).lean(),
    ]);

    const activeSubjectIds = req.user.isDemo
      ? null
      : new Set([
          ...userMaterials.map((m) => String(m.subjectId)),
          ...userSyllabi.map((s) => String(s.subjectId)),
        ]);

    // Build user-scoped subject map from user's active materials/syllabi and subjects
    const subjectMap = new Map();
    for (const s of userSubjects) {
      if (activeSubjectIds && !activeSubjectIds.has(String(s._id))) continue;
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

    const subjects = Array.from(subjectMap.values());

    const activeMasteries = masteries.filter((m) => {
      const sid = String(m.subjectId?._id || m.subjectId || '');
      return m.attempts > 0 && (!activeSubjectIds || activeSubjectIds.has(sid));
    });

    const overallMastery =
      activeMasteries.length > 0
        ? Math.round(activeMasteries.reduce((acc, m) => acc + m.masteryPercentage, 0) / activeMasteries.length)
        : 0;

    const topicsMastered = activeMasteries.filter((m) => m.masteryPercentage >= 75);
    const weakTopics = activeMasteries
      .filter((m) => m.masteryPercentage < 60)
      .sort((a, b) => a.masteryPercentage - b.masteryPercentage);

    // Subject-wise mastery for chart (only active subjects with attempted topics)
    const subjectGroup = new Map();
    for (const m of activeMasteries) {
      const sName = m.subjectId?.name || 'General';
      if (!subjectGroup.has(sName)) subjectGroup.set(sName, []);
      subjectGroup.get(sName).push(m.masteryPercentage);
    }
    const subjectMasteryChart = Array.from(subjectGroup.entries()).map(([subject, vals]) => ({
      subject: subject.length > 22 ? subject.slice(0, 20) + '…' : subject,
      fullSubject: subject,
      mastery: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
    }));

    // Filter quizzes to active subjects (so deleted materials/subjects don't leave ghost quiz graphs)
    const activeQuizzes = quizzes.filter(
      (q) => !activeSubjectIds || !q.subjectId || activeSubjectIds.has(String(q.subjectId))
    );

    // Weekly quiz performance chart
    const weeklyPerformanceChart = activeQuizzes
      .slice()
      .reverse()
      .map((q, idx) => ({
        label: q.topicName ? q.topicName.slice(0, 14) : `Quiz ${idx + 1}`,
        score: q.scorePercentage,
        date: new Date(q.completedAt || q.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      }));

    // Learning progress over time from active TopicMastery histories
    const progressPoints = [];
    for (const m of activeMasteries) {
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
    const strongVsWeakChart = activeMasteries
      .slice()
      .sort((a, b) => a.masteryPercentage - b.masteryPercentage)
      .slice(0, 8)
      .map((m) => ({
        topic: m.conceptName.length > 18 ? m.conceptName.slice(0, 16) + '…' : m.conceptName,
        mastery: m.masteryPercentage,
        status: m.masteryPercentage >= 70 ? 'Strong' : m.masteryPercentage >= 50 ? 'Developing' : 'Weak',
      }));

    // Today's study plan (Day 1 or uncompleted, scoped to active subjects)
    const todaysTasks = (plan?.tasks || [])
      .filter((t) => (!activeSubjectIds || activeSubjectIds.has(String(t.subjectId || ''))) && (t.dayNumber === 1 || !t.completed))
      .slice(0, 4);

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

    const activeMisconceptions = misconceptions.filter(
      (m) => !activeSubjectIds || !m.subjectId || activeSubjectIds.has(String(m.subjectId))
    );

    // AI Recommendations
    const recommendations = [];
    if (weakTopics.length > 0) {
      recommendations.push({
        type: 'prerequisite_repair',
        title: `Repair "${weakTopics[0].conceptName}" (${weakTopics[0].masteryPercentage}% mastery)`,
        detail: 'Low BKT mastery detected. Fixing this unlocks downstream topics faster.',
      });
    }
    if (activeMisconceptions.length > 0) {
      recommendations.push({
        type: 'misconception',
        title: `Resolve misconception in ${activeMisconceptions[0].conceptName}`,
        detail: `"${activeMisconceptions[0].misconceptionLabel}" occurred ${activeMisconceptions[0].repeatCount}x.`,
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
      overallProgress:
        activeMasteries.length > 0 ? Math.round((topicsMastered.length / activeMasteries.length) * 100) : 0,
      topicsMasteredCount: topicsMastered.length,
      totalTrackedTopics: activeMasteries.length,
      weakTopics: weakTopics.slice(0, 5),
      studyStreak: req.user.studyStreak ?? 0,
      upcomingExams,
      todaysStudyPlan: todaysTasks,
      recentQuizzes: activeQuizzes.slice(0, 5),
      activeMisconceptions,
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
