const mongoose = require('mongoose');

const textbookSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, index: true },
    authors: [{ type: String, trim: true }],
    edition: { type: String, default: '1st Edition', trim: true },
    isbn: { type: String, default: '', trim: true, index: true },
    publisher: { type: String, default: '', trim: true },
    publicationYear: { type: Number },
    subject: { type: String, required: true, trim: true, index: true },
    branch: { type: String, default: 'General', trim: true, index: true },
    universityRelevance: { type: String, default: '', trim: true },
    sourceType: { type: String, enum: ['upload', 'url'], default: 'upload' },
    sourceUrl: { type: String, default: '' },
    originalFileName: { type: String, default: '' },
    storageKey: { type: String, default: '' },
    fileHash: { type: String, default: '', index: true },
    fileSizeBytes: { type: Number, default: 0 },
    licenseType: {
      type: String,
      enum: ['open_access', 'institutional', 'publisher_permitted', 'student_personal', 'unknown'],
      default: 'open_access',
    },
    accessLevel: { type: String, enum: ['public_indexed', 'restricted_private'], default: 'public_indexed' },
    contributorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    contributorRole: { type: String, enum: ['student', 'teacher', 'admin'], default: 'student' },
    approvalStatus: {
      type: String,
      enum: ['submitted', 'pending_approval', 'approved', 'processing', 'indexed', 'failed', 'rejected', 'archived'],
      default: 'pending_approval',
      index: true,
    },
    rejectionReason: { type: String, default: '' },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    isPublished: { type: Boolean, default: false, index: true },
    pageCount: { type: Number, default: 0 },
    chapterCount: { type: Number, default: 0 },
    chunkCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

textbookSchema.index({ subject: 'text', title: 'text', authors: 'text', branch: 'text' });

module.exports = mongoose.models.Textbook || mongoose.model('Textbook', textbookSchema);
