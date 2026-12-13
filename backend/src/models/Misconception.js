const mongoose = require('mongoose');

const misconceptionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    conceptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Concept', required: true, index: true },
    conceptName: { type: String, required: true },
    questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question' },
    selectedAnswer: { type: String, required: true },
    correctAnswer: { type: String, required: true },
    misconceptionLabel: { type: String, required: true },
    confidenceLevel: { type: Number, min: 1, max: 5, default: 3 },
    repeatCount: { type: Number, default: 1 },
    priorityScore: { type: Number, default: 1 },
    status: { type: String, enum: ['active', 'resolved'], default: 'active' },
    lastOccurredAt: { type: Date, default: Date.now },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

misconceptionSchema.index({ userId: 1, conceptId: 1, misconceptionLabel: 1 });

module.exports = mongoose.model('Misconception', misconceptionSchema);
