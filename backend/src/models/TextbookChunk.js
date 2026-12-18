const mongoose = require('mongoose');

const textbookChunkSchema = new mongoose.Schema(
  {
    textbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Textbook', required: true, index: true },
    chapterId: { type: mongoose.Schema.Types.ObjectId, ref: 'TextbookChapter' },
    bookTitle: { type: String, required: true, index: true },
    edition: { type: String, default: '' },
    subject: { type: String, required: true, index: true },
    chapterTitle: { type: String, default: 'General' },
    pageNumber: { type: Number, required: true, index: true },
    chunkIndex: { type: Number, default: 0 },
    content: { type: String, required: true },
    definitions: [{ type: String }],
    formulas: [{ type: String }],
    keywords: [{ type: String, index: true }],
    embedding: [{ type: Number }],
  },
  { timestamps: true }
);

textbookChunkSchema.index({ content: 'text', chapterTitle: 'text', subject: 'text', bookTitle: 'text' });

module.exports = mongoose.models.TextbookChunk || mongoose.model('TextbookChunk', textbookChunkSchema);
