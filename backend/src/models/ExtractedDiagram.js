const mongoose = require('mongoose');

const extractedDiagramSchema = new mongoose.Schema(
  {
    textbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Textbook', required: true, index: true },
    bookTitle: { type: String, required: true },
    edition: { type: String, default: '' },
    subject: { type: String, required: true, index: true },
    chapterTitle: { type: String, default: '' },
    pageNumber: { type: Number, required: true, index: true },
    figureLabel: { type: String, default: '' },
    caption: { type: String, default: '' },
    topicKeywords: [{ type: String, index: true }],
    storageKey: { type: String, required: true },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 },
    mimeType: { type: String, default: 'image/png' },
    accessLevel: { type: String, enum: ['public_indexed', 'restricted_private'], default: 'public_indexed' },
    componentExplanation: {
      summary: { type: String, default: '' },
      importance: { type: String, default: '' },
      components: [
        {
          name: { type: String },
          meaning: { type: String },
          function: { type: String },
          interaction: { type: String },
        },
      ],
      processExplanation: { type: String, default: '' },
      studentTakeaway: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

extractedDiagramSchema.index({ textbookId: 1, pageNumber: 1 }, { unique: true });

module.exports = mongoose.models.ExtractedDiagram || mongoose.model('ExtractedDiagram', extractedDiagramSchema);
