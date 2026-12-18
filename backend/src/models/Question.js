const mongoose = require('mongoose');

const optionSchema = new mongoose.Schema(
  {
    key: { type: String, enum: ['A', 'B', 'C', 'D'], required: true },
    text: { type: String, required: true },
    misconceptionLabel: { type: String, default: '' },
    isCorrect: { type: Boolean, default: false },
  },
  { _id: false }
);

const questionSchema = new mongoose.Schema(
  {
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    conceptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Concept', required: true, index: true },
    conceptName: { type: String, required: true },
    materialId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudyMaterial' },
    questionText: { type: String, required: true },
    options: { type: [optionSchema], validate: [(v) => v.length === 4, 'Must have 4 options'] },
    correctAnswer: { type: String, enum: ['A', 'B', 'C', 'D'], required: true },
    explanation: { type: String, required: true },
    difficulty: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], default: 'Intermediate' },
    sourceCitation: { type: String, default: '' },
    figure: {
      imageUrl: { type: String, default: '' },
      caption: { type: String, default: '' },
      textbookTitle: { type: String, default: '' },
      pageNumber: { type: Number, default: 1 },
    },
    isDiagnostic: { type: Boolean, default: false },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Question', questionSchema);
