const mongoose = require('mongoose');

const pendingRegistrationSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    subjects: [{ type: String, trim: true }],
    examDate: { type: Date },
    availableStudyHoursPerDay: { type: Number, default: 3 },
    preferredLanguage: { type: String, enum: ['English', 'Telugu', 'Hindi'], default: 'English' },
    otpHash: { type: String, required: true },
    otpExpiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    resendCooldownUntil: { type: Date, required: true },
    requestCount: { type: Number, default: 1 },
    ipAddress: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now, expires: 900 }, // Auto-cleanup after 15 minutes
  },
  { timestamps: true }
);

module.exports = mongoose.model('PendingRegistration', pendingRegistrationSchema);
