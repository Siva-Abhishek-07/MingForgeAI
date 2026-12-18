const mongoose = require('mongoose');

const textbookChapterSchema = new mongoose.Schema(
  {
    textbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Textbook', required: true, index: true },
    chapterNumber: { type: Number, default: 1 },
    title: { type: String, required: true, trim: true },
    startPage: { type: Number, default: 1 },
    endPage: { type: Number, default: 1 },
  },
  { timestamps: true }
);

module.exports = mongoose.models.TextbookChapter || mongoose.model('TextbookChapter', textbookChapterSchema);
