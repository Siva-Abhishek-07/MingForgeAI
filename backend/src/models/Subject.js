const mongoose = require('mongoose');

const subjectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true },
    description: { type: String, trim: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    examDate: { type: Date },
    examWeightTotal: { type: Number, default: 100 },
    color: { type: String, default: '#f97316' },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

subjectSchema.index({ name: 1, userId: 1 });

module.exports = mongoose.model('Subject', subjectSchema);
