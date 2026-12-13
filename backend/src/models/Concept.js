const mongoose = require('mongoose');

const conceptSchema = new mongoose.Schema(
  {
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    subjectName: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true, index: true },
    description: { type: String, default: '' },
    prerequisites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Concept' }],
    dependents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Concept' }],
    examWeight: { type: Number, default: 0.7, min: 0.1, max: 1.0 },
    estimatedHours: { type: Number, default: 1.5, min: 0.25, max: 12 },
    isHighYield: { type: Boolean, default: false },
    level: { type: Number, default: 0 },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

conceptSchema.index({ subjectId: 1, slug: 1 }, { unique: true });

module.exports = mongoose.model('Concept', conceptSchema);
