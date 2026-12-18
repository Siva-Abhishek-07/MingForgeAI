const mongoose = require('mongoose');

const topicTextbookMappingSchema = new mongoose.Schema(
  {
    syllabusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', required: true, index: true },
    topicId: { type: String, required: true, index: true },
    subtopicTitle: { type: String, default: '' },
    textbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Textbook' },
    bookTitle: { type: String, required: true },
    edition: { type: String, default: '' },
    chapterTitle: { type: String, default: '' },
    pageNumbers: [{ type: Number }],
    confidence: { type: Number, default: 0, min: 0, max: 1 },
    verificationStatus: {
      type: String,
      enum: ['textbook_verified', 'partially_verified', 'not_verified'],
      default: 'not_verified',
    },
    supportingChunkIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'TextbookChunk' }],
  },
  { timestamps: true }
);

module.exports = mongoose.models.TopicTextbookMapping || mongoose.model('TopicTextbookMapping', topicTextbookMappingSchema);
