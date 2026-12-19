const Concept = require('../models/Concept');
const TopicMastery = require('../models/TopicMastery');
const Misconception = require('../models/Misconception');
const StudyPlan = require('../models/StudyPlan');
const StudyMaterial = require('../models/StudyMaterial');
const User = require('../models/User');

/**
 * Priority = (1 - Mastery) * (Dependents + 1) * ExamWeight / Time
 * Higher priority = weaker mastery, more downstream dependent concepts, higher exam weight, shorter study time.
 */
function calculateTopicPriority({ masteryRatio, dependentsCount, examWeight, estimatedHours }) {
  const time = Math.max(0.5, estimatedHours || 1.5);
  const raw = ((1 - masteryRatio) * (dependentsCount + 1) * (examWeight || 0.7)) / time;
  return Number((raw * 10).toFixed(2));
}

function getPriorityLevel(score) {
  if (score >= 7.5) return 'Critical';
  if (score >= 4.5) return 'High';
  if (score >= 2.2) return 'Medium';
  return 'Low';
}

function getExamUrgencyMultiplier(examDate, now = new Date()) {
  if (!examDate) return { multiplier: 1.0, daysUntil: null };
  const target = new Date(examDate);
  if (Number.isNaN(target.getTime())) return { multiplier: 1.0, daysUntil: null };
  const daysUntil = Math.ceil((target.getTime() - now.getTime()) / 86400000);
  if (daysUntil <= 3) return { multiplier: 1.8, daysUntil };
  if (daysUntil <= 7) return { multiplier: 1.45, daysUntil };
  if (daysUntil <= 14) return { multiplier: 1.2, daysUntil };
  return { multiplier: 1.0, daysUntil };
}

async function generateOrAdaptStudyPlan(userId, adaptationReason = 'Personalized schedule generated', options = {}) {
  const user = await User.findById(userId);
  if (!user) throw new Error('User not found');

  const requestedHours = Number(options.availableHoursPerDay);
  if (Number.isFinite(requestedHours) && requestedHours >= 1 && requestedHours <= 12) {
    user.availableStudyHoursPerDay = requestedHours;
    await user.save();
  }

  const focusSubjectNormalized =
    options.focusSubjectName && String(options.focusSubjectName).trim().toLowerCase() !== 'all'
      ? String(options.focusSubjectName).trim().toLowerCase()
      : null;
  const startFromTomorrow = Boolean(options.startFromTomorrow);

  const Subject = require('../models/Subject');
  const Syllabus = require('../models/Syllabus');
  const subjectFilter = user.isDemo ? { $or: [{ userId }, { isDemo: true }] } : { userId };
  const [userSubjects, userMaterials, userSyllabi] = await Promise.all([
    Subject.find(subjectFilter).select('_id name').lean(),
    user.isDemo ? Promise.resolve([]) : StudyMaterial.find({ userId }).select('subjectId').lean(),
    user.isDemo ? Promise.resolve([]) : Syllabus.find({ userId }).select('subjectId').lean(),
  ]);
  const activeSubjectSet = user.isDemo
    ? null
    : new Set([
        ...userMaterials.map((m) => String(m.subjectId)),
        ...userSyllabi.map((s) => String(s.subjectId)),
      ]);
  const allowedSubjectIds = userSubjects
    .filter((s) => !activeSubjectSet || activeSubjectSet.has(String(s._id)))
    .map((s) => s._id);

  const [concepts, masteries, misconceptions, materials, existingPlan] = await Promise.all([
    Concept.find({ subjectId: { $in: allowedSubjectIds } }).populate('subjectId', 'name').lean(),
    TopicMastery.find({ userId }).lean(),
    Misconception.find({ userId, status: 'active' }).lean(),
    StudyMaterial.find({ userId }).lean(),
    StudyPlan.findOne({ userId }),
  ]);

  const masteryMap = new Map(masteries.map((m) => [String(m.conceptId), m]));
  const misconceptionMap = new Map();
  for (const mc of misconceptions) {
    const key = String(mc.conceptId);
    misconceptionMap.set(key, (misconceptionMap.get(key) || 0) + mc.repeatCount);
  }

  // Map each subject (case-insensitive) to its nearest upcoming exam date from user.exams
  const now = new Date();
  const subjectExamMap = new Map();
  if (Array.isArray(user.exams)) {
    for (const ex of user.exams) {
      if (!ex?.subjectName || !ex?.examDate) continue;
      const key = String(ex.subjectName).trim().toLowerCase();
      const exDate = new Date(ex.examDate);
      if (Number.isNaN(exDate.getTime())) continue;
      const existing = subjectExamMap.get(key);
      if (!existing || exDate < existing) {
        subjectExamMap.set(key, exDate);
      }
    }
  }

  // Boost exam weight for topics explicitly flagged as recurring/important in uploaded papers
  const importantTopicSet = new Set();
  for (const mat of materials) {
    for (const imp of mat.importantTopics || []) {
      if (imp.topic) importantTopicSet.add(imp.topic.toLowerCase());
    }
  }

  // Preserve completed tasks ONLY if their subject is still active for this user
  const allowedSubjectStrSet = new Set(allowedSubjectIds.map((id) => String(id)));
  const completedTasks = existingPlan
    ? existingPlan.tasks.filter((t) => t.completed && allowedSubjectStrSet.has(String(t.subjectId || '')))
    : [];
  const completedConceptIds = new Set(completedTasks.map((t) => String(t.conceptId || '')));
  const completedNames = new Set(completedTasks.map((t) => String(t.topicName || '').toLowerCase()));

  const remainingConcepts = concepts.filter(
    (c) => !completedConceptIds.has(String(c._id)) && !completedNames.has(String(c.name || '').toLowerCase())
  );

  const scoredConcepts = remainingConcepts.map((c) => {
    const m = masteryMap.get(String(c._id));
    const masteryRatio = m ? m.masteryPercentage / 100 : 0.25;
    const dependentsCount = (c.dependents || []).length;
    const isRecurring = importantTopicSet.has(c.name.toLowerCase());
    const effectiveWeight = Math.min(1.0, (c.examWeight || 0.7) + (isRecurring ? 0.2 : 0));
    const repeatMistakes = misconceptionMap.get(String(c._id)) || 0;

    const subjectName = c.subjectName || c.subjectId?.name || 'General';
    const subjectKey = subjectName.trim().toLowerCase();
    const subjectExamDate = subjectExamMap.get(subjectKey) || user.examDate || null;
    const { multiplier: urgencyMultiplier, daysUntil } = getExamUrgencyMultiplier(subjectExamDate, now);

    let priorityScore = calculateTopicPriority({
      masteryRatio,
      dependentsCount,
      examWeight: effectiveWeight,
      estimatedHours: c.estimatedHours || 1.5,
    });

    priorityScore = Number((priorityScore * urgencyMultiplier).toFixed(2));

    if (repeatMistakes > 0) {
      priorityScore = Number((priorityScore + repeatMistakes * 1.2).toFixed(2));
    }

    if (focusSubjectNormalized && subjectKey === focusSubjectNormalized) {
      priorityScore = Number((priorityScore + 5.0).toFixed(2));
    }

    // Prerequisite repair if mastery < 0.55 and has dependents
    let taskType = 'core_study';
    let reason = `Mastery is ${Math.round(masteryRatio * 100)}% with exam weight ${Math.round(effectiveWeight * 100)}%.`;

    if (masteryRatio < 0.55 && dependentsCount > 0) {
      taskType = 'prerequisite_repair';
      reason = `Weak prerequisite (${Math.round(masteryRatio * 100)}% mastery) blocking ${dependentsCount} downstream topic(s).`;
    } else if (repeatMistakes > 0) {
      taskType = 'practice_quiz';
      reason = `${repeatMistakes} active misconception(s) detected; targeted repair recommended.`;
    } else if (masteryRatio >= 0.75) {
      taskType = 'spaced_revision';
      reason = `Strong mastery (${Math.round(masteryRatio * 100)}%); scheduled for spaced retention review.`;
    }

    if (daysUntil !== null && daysUntil >= 0 && daysUntil <= 14) {
      reason += ` Exam in ${daysUntil === 0 ? 'today' : `${daysUntil}d`}.`;
    }
    if (focusSubjectNormalized && subjectKey === focusSubjectNormalized) {
      reason += ' Prioritized by focus selection.';
    }

    return {
      concept: c,
      masteryRatio,
      priorityScore,
      priorityLevel: getPriorityLevel(priorityScore),
      taskType,
      reason,
      durationMinutes: masteryRatio >= 0.75 ? 30 : Math.min(90, Math.round((c.estimatedHours || 1) * 45)),
    };
  });

  // Sort highest priority first
  scoredConcepts.sort((a, b) => b.priorityScore - a.priorityScore);

  const dailyMinutesBudget = Math.max(60, Math.round((user.availableStudyHoursPerDay || 3) * 60));
  const baseDate = new Date(now);
  if (startFromTomorrow) {
    baseDate.setDate(baseDate.getDate() + 1);
  }

  // Account for completed tasks already done today when packing Day 1
  const todayStr = now.toDateString();
  const completedTodayMinutes = startFromTomorrow
    ? 0
    : completedTasks
        .filter((t) => new Date(t.scheduledDate).toDateString() === todayStr)
        .reduce((sum, t) => sum + (t.durationMinutes || 0), 0);

  const freshTasks = [];
  let currentDay = 1;
  let minutesUsedToday = completedTodayMinutes;

  for (const item of scoredConcepts.slice(0, 14)) {
    if (minutesUsedToday + item.durationMinutes > dailyMinutesBudget && minutesUsedToday > 0) {
      currentDay += 1;
      minutesUsedToday = 0;
    }

    const scheduledDate = new Date(baseDate);
    scheduledDate.setDate(baseDate.getDate() + (currentDay - 1));

    const revisionDate = new Date(scheduledDate);
    revisionDate.setDate(scheduledDate.getDate() + (item.masteryRatio < 0.5 ? 2 : 4));

    freshTasks.push({
      dayNumber: currentDay,
      scheduledDate,
      revisionDate,
      conceptId: item.concept._id,
      subjectId: item.concept.subjectId?._id || item.concept.subjectId,
      subjectName: item.concept.subjectName || item.concept.subjectId?.name || 'General',
      topicName: item.concept.name,
      taskType: item.taskType,
      durationMinutes: item.durationMinutes,
      priorityScore: item.priorityScore,
      priorityLevel: item.priorityLevel,
      reason: item.reason,
      completed: false,
    });

    minutesUsedToday += item.durationMinutes;
  }

  let plan = existingPlan;
  if (!plan) {
    plan = new StudyPlan({
      userId,
      examDate: user.examDate || new Date(Date.now() + 21 * 86400000),
      availableHoursPerDay: user.availableStudyHoursPerDay || 3,
      adaptationCount: 1,
      lastAdaptedReason: adaptationReason,
      tasks: freshTasks,
    });
  } else {
    plan.tasks = [...completedTasks, ...freshTasks];
    plan.adaptationCount += 1;
    plan.lastAdaptedReason = adaptationReason;
    plan.examDate = user.examDate || plan.examDate;
    plan.availableHoursPerDay = user.availableStudyHoursPerDay || plan.availableHoursPerDay;
  }

  await plan.save();
  return plan;
}

async function reschedulePlanTask(userId, taskId, shiftDays) {
  const plan = await StudyPlan.findOne({ userId });
  if (!plan) return { error: 'Study plan not found.', status: 404 };

  const task = plan.tasks.id(taskId);
  if (!task) return { error: 'Task not found.', status: 404 };

  const delta = Number(shiftDays);
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 30) {
    return { error: 'shiftDays must be a non-zero integer between -30 and 30.', status: 400 };
  }

  const nextDay = Math.max(1, (task.dayNumber || 1) + delta);
  const actualDelta = nextDay - (task.dayNumber || 1);
  if (actualDelta === 0) {
    return { plan, updatedTask: task };
  }

  task.dayNumber = nextDay;
  const nextScheduled = new Date(task.scheduledDate || Date.now());
  nextScheduled.setDate(nextScheduled.getDate() + actualDelta);
  task.scheduledDate = nextScheduled;

  const nextRevision = new Date(nextScheduled);
  nextRevision.setDate(nextScheduled.getDate() + 3);
  task.revisionDate = nextRevision;

  plan.adaptationCount += 1;
  plan.lastAdaptedReason = `Rescheduled "${task.topicName}" to Day ${nextDay}`;
  await plan.save();
  return { plan, updatedTask: task };
}

module.exports = {
  calculateTopicPriority,
  getExamUrgencyMultiplier,
  generateOrAdaptStudyPlan,
  reschedulePlanTask,
};
