const mongoose = require('mongoose');

const textbookProcessingJobSchema = new mongoose.Schema(
  {
    textbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Textbook', required: true, index: true },
    triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    status: {
      type: String,
      enum: ['queued', 'processing', 'indexed', 'failed'],
      default: 'queued',
      index: true,
    },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    attempts: { type: Number, default: 0 },
    errorMessage: { type: String, default: '' },
    logs: [
      {
        at: { type: Date, default: Date.now },
        level: { type: String, default: 'info' },
        message: { type: String },
      },
    ],
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.models.TextbookProcessingJob || mongoose.model('TextbookProcessingJob', textbookProcessingJobSchema);
