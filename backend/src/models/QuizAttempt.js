const mongoose = require('mongoose');

const quizAttemptSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    subjectName: { type: String, required: true },
    conceptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Concept' },
    topicName: { type: String, default: 'Full Subject' },
    mode: { type: String, enum: ['topic', 'subject', 'timed', 'diagnostic'], default: 'topic' },
    quizType: { type: String, enum: ['practice', 'assessment'], default: 'practice' },
    difficulty: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], default: 'Intermediate' },
    timeLimitSeconds: { type: Number, default: 0 },
    timeSpentSeconds: { type: Number, default: 0 },
    questionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Question' }],
    totalQuestions: { type: Number, default: 0 },
    answeredCount: { type: Number, default: 0 },
    correctCount: { type: Number, default: 0 },
    scorePercentage: { type: Number, default: 0 },
    status: { type: String, enum: ['in_progress', 'completed'], default: 'in_progress' },
    generationSource: { type: String, enum: ['gemini', 'material-fallback', 'demo-seed'], default: 'gemini' },
    completedAt: { type: Date },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('QuizAttempt', quizAttemptSchema);
