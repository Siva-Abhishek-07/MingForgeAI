const mongoose = require('mongoose');

const studentAnswerSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    quizAttemptId: { type: mongoose.Schema.Types.ObjectId, ref: 'QuizAttempt', required: true, index: true },
    questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question', required: true },
    conceptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Concept', required: true, index: true },
    selectedAnswer: { type: String, enum: ['A', 'B', 'C', 'D'], required: true },
    correctAnswer: { type: String, enum: ['A', 'B', 'C', 'D'], required: true },
    isCorrect: { type: Boolean, required: true },
    confidenceLevel: { type: Number, min: 1, max: 5, required: true },
    misconceptionLabel: { type: String, default: '' },
    masteryBefore: { type: Number },
    masteryAfter: { type: Number },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('StudentAnswer', studentAnswerSchema);
