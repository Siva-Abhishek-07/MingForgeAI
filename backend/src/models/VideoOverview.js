const mongoose = require('mongoose');

const sceneSchema = new mongoose.Schema(
  {
    sceneTitle: { type: String, required: true },
    narration: { type: String, required: true },
    captions: { type: String, required: true },
    visualType: {
      type: String,
      enum: ['intro', 'flow', 'phases', 'comparison', 'timeline', 'summary'],
      default: 'flow',
    },
    visualData: { type: mongoose.Schema.Types.Mixed, default: {} },
    animationInstructions: { type: String, default: '' },
    duration: { type: Number, default: 15 },
  },
  { _id: false }
);

const videoOverviewSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: String, required: true, trim: true },
    topic: { type: String, required: true, trim: true },
    level: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], default: 'Intermediate' },
    durationMinutes: { type: Number, default: 2 },
    language: { type: String, enum: ['English', 'Telugu', 'Hindi'], default: 'English' },
    title: { type: String, required: true },
    introduction: { type: String, default: '' },
    objectives: [{ type: String }],
    scenes: [sceneSchema],
    summary: { type: String, default: '' },
    keyTakeaways: [{ type: String }],
    source: { type: String, enum: ['gemini', 'fallback'], default: 'gemini' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('VideoOverview', videoOverviewSchema);
