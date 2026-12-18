const mongoose = require('mongoose');

const studyMaterialSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    subjectName: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    materialType: {
      type: String,
      enum: ['syllabus', 'notes', 'previous_paper', 'textbook'],
      default: 'notes',
    },
    fileName: { type: String, required: true },
    fileSize: { type: Number, required: true },
    mimeType: { type: String, default: 'application/pdf' },
    authors: [{ type: String }],
    isbn: { type: String, default: '' },
    sourceUrl: { type: String, default: '' },
    coverUrl: { type: String, default: '' },
    isLockedTextbook: { type: Boolean, default: false },
    chapters: [
      {
        title: String,
        pageStart: { type: Number, default: 1 },
      },
    ],
    chunks: [
      {
        pageNumber: { type: Number, default: 1 },
        chapter: { type: String, default: '' },
        text: { type: String, default: '' },
      },
    ],
    figures: [
      {
        figureId: String,
        title: String,
        caption: String,
        pageNumber: { type: Number, default: 1 },
        imageUrl: String,
        keywords: [{ type: String }],
        sourceType: { type: String, enum: ['pdf-extracted', 'diagram-generated'], default: 'pdf-extracted' },
      },
    ],
    extractedText: { type: String, default: '' },
    extractedTopics: [{ type: String }],
    importantTopics: [
      {
        topic: String,
        frequency: { type: Number, default: 1 },
        examWeight: { type: Number, default: 0.7 },
        reason: String,
      },
    ],
    aiExtractionSource: { type: String, enum: ['gemini', 'heuristic-fallback', 'demo-seed'], default: 'gemini' },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('StudyMaterial', studyMaterialSchema);
