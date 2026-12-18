const mongoose = require('mongoose');

const textbookAuditLogSchema = new mongoose.Schema(
  {
    textbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Textbook', index: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: { type: String, default: 'student' },
    action: {
      type: String,
      enum: ['submitted', 'approved', 'rejected', 'published', 'archived', 'edited', 'indexed', 'failed', 'retried', 'deleted'],
      required: true,
    },
    details: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.models.TextbookAuditLog || mongoose.model('TextbookAuditLog', textbookAuditLogSchema);
