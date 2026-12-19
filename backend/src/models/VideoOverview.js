const mongoose = require('mongoose');

const sceneSchema = new mongoose.Schema(
  {
    sceneNumber: { type: Number, default: 1 },
    sceneTitle: { type: String, required: true },
    objective: { type: String, default: '' },
    sceneType: { type: String, default: 'board_teacher' },
    animationStyle: { type: String, default: 'board_teacher' },
    theme: { type: String, default: 'chalkboard' },
    cameraMotion: { type: String, default: 'static' },
    transition: { type: String, default: 'fade' },
    narration: { type: String, required: true },
    captions: { type: String, required: true },
    subtitleText: { type: String, default: '' },
    visualType: {
      type: String,
      enum: ['intro', 'flow', 'phases', 'comparison', 'timeline', 'summary', 'diagram', 'formula', 'quiz'],
      default: 'flow',
    },
    visualDescription: { type: String, default: '' },
    visualData: { type: mongoose.Schema.Types.Mixed, default: {} },
    animationInstructions: { type: String, default: '' },
    duration: { type: Number, default: 15 },
    sourceTextbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Textbook', default: null },
    chapterReference: { type: String, default: '' },
    pageReference: { type: String, default: '' },
    supportingPassageIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'TextbookChunk' }],
    assetUrl: { type: String, default: '' },
    assetSource: { type: String, default: 'board_teacher' },
  },
  { _id: false }
);

const videoOverviewSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    syllabusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', default: null },
    subject: { type: String, required: true, trim: true },
    topic: { type: String, required: true, trim: true },
    topicKey: { type: String, default: '', index: true },
    cacheKey: { type: String, default: '', index: true },
    level: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], default: 'Intermediate' },
    durationMinutes: { type: Number, default: 2 },
    language: { type: String, enum: ['English', 'Telugu', 'Hindi'], default: 'English' },
    presentationMode: { type: String, enum: ['neso_whiteboard', 'handwriting', 'html_animation'], default: 'neso_whiteboard' },
    title: { type: String, required: true },
    introduction: { type: String, default: '' },
    objectives: [{ type: String }],
    scenes: [sceneSchema],
    summary: { type: String, default: '' },
    keyTakeaways: [{ type: String }],
    textbookIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Textbook' }],
    matchedBook: { type: mongoose.Schema.Types.Mixed, default: null },
    verificationStatus: {
      type: String,
      enum: ['Textbook verified', 'Partially verified', 'Not verified'],
      default: 'Not verified',
    },
    verificationSummary: { type: String, default: '' },
    sourceReferences: [{ type: mongoose.Schema.Types.Mixed }],
    status: {
      type: String,
      enum: ['completed', 'insufficient_coverage', 'failed'],
      default: 'completed',
    },
    timeline: { type: mongoose.Schema.Types.Mixed, default: null },
    source: { type: String, enum: ['gemini', 'fallback'], default: 'gemini' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('VideoOverview', videoOverviewSchema);
