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

async function generateOrAdaptStudyPlan(userId, adaptationReason = 'Personalized schedule generated') {
  const user = await User.findById(userId);
  if (!user) throw new Error('User not found');

  const Subject = require('../models/Subject');
  const subjectFilter = user.isDemo ? { $or: [{ userId }, { isDemo: true }] } : { userId };
  const userSubjects = await Subject.find(subjectFilter).select('_id').lean();
  const allowedSubjectIds = userSubjects.map((s) => s._id);

  const concepts = await Concept.find({ subjectId: { $in: allowedSubjectIds } }).populate('subjectId', 'name').lean();
  const masteries = await TopicMastery.find({ userId }).lean();
  const misconceptions = await Misconception.find({ userId, status: 'active' }).lean();
  const materials = await StudyMaterial.find({ userId }).lean();

  const masteryMap = new Map(masteries.map((m) => [String(m.conceptId), m]));
  const misconceptionMap = new Map();
  for (const mc of misconceptions) {
    const key = String(mc.conceptId);
    misconceptionMap.set(key, (misconceptionMap.get(key) || 0) + mc.repeatCount);
  }

  // Boost exam weight for topics explicitly flagged as recurring/important in uploaded papers
  const importantTopicSet = new Set();
  for (const mat of materials) {
    for (const imp of mat.importantTopics || []) {
      if (imp.topic) importantTopicSet.add(imp.topic.toLowerCase());
    }
  }

  const scoredConcepts = concepts.map((c) => {
    const m = masteryMap.get(String(c._id));
    const masteryRatio = m ? m.masteryPercentage / 100 : 0.25;
    const dependentsCount = (c.dependents || []).length;
    const isRecurring = importantTopicSet.has(c.name.toLowerCase());
    const effectiveWeight = Math.min(1.0, (c.examWeight || 0.7) + (isRecurring ? 0.2 : 0));
    const repeatMistakes = misconceptionMap.get(String(c._id)) || 0;

    let priorityScore = calculateTopicPriority({
      masteryRatio,
      dependentsCount,
      examWeight: effectiveWeight,
      estimatedHours: c.estimatedHours || 1.5,
    });

    if (repeatMistakes > 0) {
      priorityScore = Number((priorityScore + repeatMistakes * 1.2).toFixed(2));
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

  // Sort highest priority first, keeping unmastered prerequisites ahead of their dependents
  scoredConcepts.sort((a, b) => b.priorityScore - a.priorityScore);

  const dailyMinutesBudget = Math.max(60, Math.round((user.availableStudyHoursPerDay || 3) * 60));
  const now = new Date();
  const tasks = [];

  let currentDay = 1;
  let minutesUsedToday = 0;

  for (const item of scoredConcepts.slice(0, 14)) {
    if (minutesUsedToday + item.durationMinutes > dailyMinutesBudget && minutesUsedToday > 0) {
      currentDay += 1;
      minutesUsedToday = 0;
    }

    const scheduledDate = new Date(now);
    scheduledDate.setDate(now.getDate() + (currentDay - 1));

    const revisionDate = new Date(scheduledDate);
    revisionDate.setDate(scheduledDate.getDate() + (item.masteryRatio < 0.5 ? 2 : 4));

    tasks.push({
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

  let plan = await StudyPlan.findOne({ userId });
  if (!plan) {
    plan = new StudyPlan({
      userId,
      examDate: user.examDate || new Date(Date.now() + 21 * 86400000),
      availableHoursPerDay: user.availableStudyHoursPerDay || 3,
      adaptationCount: 1,
      lastAdaptedReason: adaptationReason,
      tasks,
    });
  } else {
    // Preserve completed tasks from today if any, and replace upcoming uncompleted tasks
    const completedTasks = plan.tasks.filter((t) => t.completed);
    const completedNames = new Set(completedTasks.map((t) => t.topicName));
    const freshTasks = tasks.filter((t) => !completedNames.has(t.topicName));
    plan.tasks = [...completedTasks, ...freshTasks];
    plan.adaptationCount += 1;
    plan.lastAdaptedReason = adaptationReason;
    plan.examDate = user.examDate || plan.examDate;
    plan.availableHoursPerDay = user.availableStudyHoursPerDay || plan.availableHoursPerDay;
  }

  await plan.save();
  return plan;
}

module.exports = {
  calculateTopicPriority,
  generateOrAdaptStudyPlan,
};
