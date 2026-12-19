const StudyPlan = require('../models/StudyPlan');
const StudyMaterial = require('../models/StudyMaterial');
const Syllabus = require('../models/Syllabus');
const { generateOrAdaptStudyPlan, reschedulePlanTask } = require('../services/plannerService');
const { recordStudyActivity, extractTimezoneOffset } = require('../services/streakService');

async function generatePlan(req, res, next) {
  try {
    const reason = req.body?.reason || 'Manually regenerated personalized adaptive schedule';
    const options = {
      availableHoursPerDay: req.body?.availableHoursPerDay,
      focusSubjectName: req.body?.focusSubjectName,
      startFromTomorrow: req.body?.startFromTomorrow,
    };
    const plan = await generateOrAdaptStudyPlan(req.user._id, reason, options);
    res.json({ plan });
  } catch (err) {
    next(err);
  }
}

async function getPlan(req, res, next) {
  try {
    let plan = await StudyPlan.findOne({ userId: req.user._id }).lean();
    if (!req.user.isDemo && plan && Array.isArray(plan.tasks) && plan.tasks.length > 0) {
      const [mats, syls] = await Promise.all([
        StudyMaterial.find({ userId: req.user._id }).select('subjectId').lean(),
        Syllabus.find({ userId: req.user._id }).select('subjectId').lean(),
      ]);
      const activeIds = new Set([
        ...mats.map((m) => String(m.subjectId)),
        ...syls.map((s) => String(s.subjectId)),
      ]);
      const hasStaleTasks = plan.tasks.some((t) => !activeIds.has(String(t.subjectId || '')));
      if (hasStaleTasks) {
        plan = await generateOrAdaptStudyPlan(req.user._id, 'Refreshed active subjects schedule');
      }
    }
    if (!plan) {
      plan = await generateOrAdaptStudyPlan(req.user._id, 'Initial personalized schedule');
    }
    res.json({ plan });
  } catch (err) {
    next(err);
  }
}

async function toggleTask(req, res, next) {
  try {
    const plan = await StudyPlan.findOne({ userId: req.user._id });
    if (!plan) return res.status(404).json({ error: 'Study plan not found.' });

    const task = plan.tasks.id(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found.' });

    task.completed = typeof req.body.completed === 'boolean' ? req.body.completed : !task.completed;
    task.completedAt = task.completed ? new Date() : undefined;
    await plan.save();

    if (task.completed) {
      await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);
    }

    res.json({ plan, updatedTask: task });
  } catch (err) {
    next(err);
  }
}

async function rescheduleTask(req, res, next) {
  try {
    const result = await reschedulePlanTask(req.user._id, req.params.id, req.body?.shiftDays);
    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    res.json({ plan: result.plan, updatedTask: result.updatedTask });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  generatePlan,
  getPlan,
  toggleTask,
  rescheduleTask,
};
