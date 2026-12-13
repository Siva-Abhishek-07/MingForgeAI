const mongoose = require('mongoose');

const studyTaskSchema = new mongoose.Schema({
  dayNumber: { type: Number, required: true },
  scheduledDate: { type: Date, required: true },
  revisionDate: { type: Date, required: true },
  conceptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Concept' },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject' },
  subjectName: { type: String, required: true },
  topicName: { type: String, required: true },
  taskType: {
    type: String,
    enum: ['prerequisite_repair', 'core_study', 'spaced_revision', 'practice_quiz'],
    default: 'core_study',
  },
  durationMinutes: { type: Number, required: true },
  priorityScore: { type: Number, required: true },
  priorityLevel: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], default: 'High' },
  reason: { type: String, required: true },
  completed: { type: Boolean, default: false },
  completedAt: { type: Date },
});

const studyPlanSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    examDate: { type: Date },
    availableHoursPerDay: { type: Number, default: 3 },
    adaptationCount: { type: Number, default: 0 },
    lastAdaptedReason: { type: String, default: 'Initial personalized schedule' },
    tasks: [studyTaskSchema],
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('StudyPlan', studyPlanSchema);
