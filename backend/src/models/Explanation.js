const mongoose = require('mongoose');

const explanationSchema = new mongoose.Schema(
  {
    cacheKey: { type: String, required: true, unique: true, index: true },
    conceptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Concept', index: true },
    conceptName: { type: String, required: true },
    misconceptionLabel: { type: String, required: true },
    language: { type: String, enum: ['English', 'Telugu', 'Hindi'], default: 'English' },
    sourceContextHash: { type: String, default: 'none' },
    studentAnswered: { type: String, required: true },
    correctAnswer: { type: String, required: true },
    whySelectedIsIncorrect: { type: String, required: true },
    misconceptionBehindMistake: { type: String, required: true },
    missingPrerequisiteConcept: { type: String, required: true },
    simpleExplanation: { type: String, required: true },
    realWorldExample: { type: String, required: true },
    correctiveExercise: { type: String, required: true },
    followUpQuestion: { type: String, required: true },
    groundedInMaterial: { type: Boolean, default: false },
    materialLimitationNote: { type: String, default: '' },
    source: { type: String, enum: ['gemini', 'fallback', 'demo-seed'], default: 'gemini' },
    hitCount: { type: Number, default: 1 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Explanation', explanationSchema);
