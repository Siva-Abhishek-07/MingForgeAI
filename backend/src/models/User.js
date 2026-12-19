const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['student', 'teacher', 'admin'], default: 'student', index: true },
    subjects: [{ type: String, trim: true }],
    examDate: { type: Date },
    exams: [
      {
        subjectName: { type: String, required: true, trim: true },
        examDate: { type: Date, required: true },
      },
    ],
    availableStudyHoursPerDay: { type: Number, default: 3, min: 0.5, max: 16 },
    preferredLanguage: { type: String, enum: ['English', 'Telugu', 'Hindi'], default: 'English' },
    studyStreak: { type: Number, default: 0 },
    lastActiveDate: { type: Date, default: Date.now },
    lastActiveLocalDate: { type: String, default: '' },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
