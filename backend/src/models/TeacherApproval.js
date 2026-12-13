const mongoose = require('mongoose');

const teacherApprovalSchema = new mongoose.Schema(
  {
    itemType: { type: String, enum: ['misconception_mapping', 'ai_explanation'], required: true },
    subjectName: { type: String, required: true },
    conceptName: { type: String, required: true },
    questionText: { type: String, default: '' },
    incorrectOption: { type: String, default: '' },
    proposedMisconception: { type: String, default: '' },
    correctedMisconception: { type: String, default: '' },
    explanationSnippet: { type: String, default: '' },
    status: { type: String, enum: ['pending', 'approved', 'corrected', 'rejected'], default: 'pending', index: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewerNotes: { type: String, default: '' },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('TeacherApproval', teacherApprovalSchema);
