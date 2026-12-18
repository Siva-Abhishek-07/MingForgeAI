const mongoose = require('mongoose');

const mindMapSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: String, required: true, trim: true },
    topic: { type: String, required: true, trim: true },
    instructions: { type: String, default: '', trim: true },
    tree: { type: mongoose.Schema.Types.Mixed, required: true },
    source: { type: String, enum: ['gemini', 'fallback'], default: 'gemini' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('MindMap', mindMapSchema);
