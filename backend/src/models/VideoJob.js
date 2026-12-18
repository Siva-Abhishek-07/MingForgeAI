const mongoose = require('mongoose');

const videoJobSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    syllabusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', default: null },
    subject: { type: String, default: 'General', trim: true },
    topic: { type: String, required: true, trim: true },
    topicKey: { type: String, default: '' },
    chapter: { type: String, default: '', trim: true },
    preferredBooks: [{ type: String }],
    userPrompt: { type: String, required: true, trim: true },
    useDefaultDuration: { type: Boolean, default: true },
    durationMinutes: { type: Number, default: 2, min: 1, max: 30 },
    language: { type: String, enum: ['English', 'Telugu', 'Hindi'], default: 'English' },
    status: {
      type: String,
      enum: [
        'queued',
        'retrieving_textbook',
        'analyzing_topic',
        'planning',
        'resolving_assets',
        'preparing_animations',
        'generating_narration',
        'synchronizing',
        'rendering',
        'completed',
        'failed',
      ],
      default: 'queued',
      index: true,
    },
    stageLabel: { type: String, default: 'Queued' },
    progressPct: { type: Number, default: 0, min: 0, max: 100 },
    errorMessage: { type: String, default: '' },
    cacheKey: { type: String, default: '', index: true },
    cachedVideoId: { type: mongoose.Schema.Types.ObjectId, ref: 'VideoOverview', default: null },
    verificationStatus: {
      type: String,
      enum: ['Textbook verified', 'Partially verified', 'Not verified'],
      default: 'Not verified',
    },
    matchedBook: { type: mongoose.Schema.Types.Mixed, default: null },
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
