const mongoose = require('mongoose');

const topicMasterySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    conceptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Concept', required: true, index: true },
    conceptName: { type: String, required: true },
    pL: { type: Number, default: 0.25, min: 0.01, max: 0.99 },
    pT: { type: Number, default: 0.18, min: 0.01, max: 0.9 },
    pS: { type: Number, default: 0.12, min: 0.01, max: 0.5 },
    pG: { type: Number, default: 0.25, min: 0.01, max: 0.5 },
    masteryPercentage: { type: Number, default: 25, min: 0, max: 100 },
    attempts: { type: Number, default: 0 },
    correctCount: { type: Number, default: 0 },
    lastConfidence: { type: Number, default: 3 },
    history: [
      {
        masteryPercentage: Number,
        isCorrect: Boolean,
        confidence: Number,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    lastPracticedAt: { type: Date, default: Date.now },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

topicMasterySchema.index({ userId: 1, conceptId: 1 }, { unique: true });

module.exports = mongoose.model('TopicMastery', topicMasterySchema);
