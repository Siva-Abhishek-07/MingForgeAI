const mongoose = require('mongoose');

const videoJobSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: String, default: 'General', trim: true },
    topic: { type: String, required: true, trim: true },
    chapter: { type: String, default: '', trim: true },
    userPrompt: { type: String, required: true, trim: true },
    useDefaultDuration: { type: Boolean, default: true },
    durationMinutes: { type: Number, default: 2, min: 1, max: 30 },
    language: { type: String, enum: ['English', 'Telugu', 'Hindi'], default: 'English' },
    status: {
      type: String,
      enum: ['queued', 'planning', 'resolving_assets', 'rendering', 'completed', 'failed'],
      default: 'queued',
      index: true,
    },
    progressPct: { type: Number, default: 0, min: 0, max: 100 },
    errorMessage: { type: String, default: '' },
    uploadedAssets: [
      {
        originalName: { type: String },
        mimeType: { type: String },
        storageKey: { type: String },
        assetUrl: { type: String },
      },
    ],
    timeline: { type: mongoose.Schema.Types.Mixed, default: null },
    rendererProvider: { type: String, default: 'canvas_1080p_webm' },
  },
  { timestamps: true }
);

module.exports = mongoose.models.VideoJob || mongoose.model('VideoJob', videoJobSchema);
