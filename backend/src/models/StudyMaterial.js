const mongoose = require('mongoose');

const studyMaterialSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    subjectName: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    materialType: {
      type: String,
      enum: ['syllabus', 'notes', 'previous_paper'],
      default: 'notes',
    },
    fileName: { type: String, required: true },
    fileSize: { type: Number, required: true },
    mimeType: { type: String, default: 'application/pdf' },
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
