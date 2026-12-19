const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Subject = require('../models/Subject');
const PendingRegistration = require('../models/PendingRegistration');
const { getJwtSecret } = require('../middleware/auth');
const { generateOrAdaptStudyPlan } = require('../services/plannerService');
const { sendOtpEmail } = require('../services/emailService');
const { getLocalDateKey, extractTimezoneOffset } = require('../services/streakService');

function hashOtp(otp, email) {
  return crypto.createHash('sha256').update(`${otp}:${email}`).digest('hex');
}

function safeCompareHex(a, b) {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(user) {
  return jwt.sign({ userId: user._id, role: user.role }, getJwtSecret(), { expiresIn: '7d' });
}

function sanitizeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    subjects: user.subjects,
    examDate: user.examDate,
    exams: user.exams || [],
    availableStudyHoursPerDay: user.availableStudyHoursPerDay,
    preferredLanguage: user.preferredLanguage,
    studyStreak: user.studyStreak,
    isDemo: user.isDemo,
  };
}

async function register(req, res, next) {
  try {
    const {
      name,
      email,
      password,
      confirmPassword,
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    const cleanName = String(name).trim();
    if (cleanName.length < 2 || cleanName.length > 60) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
    }
    const cleanEmail = String(email).toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }
    if (password.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(password)) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters and include both a letter and a number.',
      });
    }

    const existing = await User.findOne({ email: cleanEmail });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await User.create({
      name: cleanName,
      email: cleanEmail,
      passwordHash,
      role: 'student',
      subjects: [],
      exams: [],
      studyStreak: 0,
    });

    await generateOrAdaptStudyPlan(user._id, 'Initial study plan created on registration').catch(() => {});

    const token = signToken(user);
    res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    user.lastActiveDate = new Date();
    await user.save();

    const token = signToken(user);
    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

async function getMe(req, res) {
  res.json({ user: sanitizeUser(req.user) });
}

async function updatePreferences(req, res, next) {
  try {
    const { preferredLanguage, availableStudyHoursPerDay, examDate, subjects } = req.body;
    const user = await User.findById(req.user._id);
    if (preferredLanguage !== undefined) {
      if (!['English', 'Telugu', 'Hindi'].includes(preferredLanguage)) {
        return res.status(400).json({ error: 'Preferred language must be English, Telugu, or Hindi.' });
      }
      user.preferredLanguage = preferredLanguage;
    }
    if (availableStudyHoursPerDay !== undefined) {
      const hrs = Number(availableStudyHoursPerDay);
      if (Number.isNaN(hrs) || hrs < 0.5 || hrs > 16) {
        return res.status(400).json({ error: 'Available study hours must be between 0.5 and 16.' });
      }
      user.availableStudyHoursPerDay = hrs;
    }
    if (examDate !== undefined) {
      const parsed = new Date(examDate);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ error: 'Invalid exam date.' });
      }
      user.examDate = parsed;
    }
    if (Array.isArray(subjects)) {
      user.subjects = subjects.map((s) => String(s).trim()).filter(Boolean);
    }
    await user.save();

    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

async function sendOtp(req, res, next) {
  try {
    const {
      name,
      email,
      password,
      confirmPassword,
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    const cleanName = String(name).trim();
    if (cleanName.length < 2 || cleanName.length > 60) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
    }
    const cleanEmail = String(email).toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }
    if (password.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(password)) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters and include both a letter and a number.',
      });
    }

    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const existingPending = await PendingRegistration.findOne({ email: cleanEmail });
    if (existingPending) {
      if (existingPending.resendCooldownUntil > new Date()) {
        const waitSec = Math.ceil((existingPending.resendCooldownUntil - Date.now()) / 1000);
        return res.status(429).json({ error: `Please wait ${waitSec}s before requesting another OTP.` });
      }
      if (existingPending.requestCount >= 5) {
        return res.status(429).json({ error: 'Too many OTP requests. Please try again in 15 minutes.' });
      }
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = hashOtp(otp, cleanEmail);
    const passwordHash = await bcrypt.hash(password, 10);

    // Send email first — only persist & report success if delivery succeeds
    const delivery = await sendOtpEmail(cleanEmail, otp);

    await PendingRegistration.findOneAndUpdate(
      { email: cleanEmail },
      {
        email: cleanEmail,
        name: cleanName,
        passwordHash,
        subjects: [],
        otpHash,
        otpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 0,
        resendCooldownUntil: new Date(Date.now() + 60 * 1000),
        requestCount: (existingPending?.requestCount || 0) + 1,
        ipAddress: req.ip || '',
      },
      { upsert: true, new: true }
    );

    res.json({
      message: delivery?.devMode
        ? 'Local dev mode: email service not configured — use the OTP displayed.'
        : 'OTP sent successfully',
      expiresInSeconds: 300,
      cooldownSeconds: 60,
      ...(delivery?.devMode ? { devOtp: delivery.devOtp } : {}),
    });
  } catch (err) {
    next(err);
  }
}

async function verifyOtp(req, res, next) {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ error: 'Email and 6-digit OTP are required.' });
    }
    const cleanEmail = String(email).toLowerCase().trim();
    const cleanOtp = String(otp).trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ error: 'OTP must be a 6-digit number.' });
    }

    const pending = await PendingRegistration.findOne({ email: cleanEmail });
    if (!pending) {
      return res.status(404).json({ error: 'No pending registration found. Please request a new OTP.' });
    }

    if (pending.otpExpiresAt < new Date()) {
      return res.status(400).json({ error: 'OTP has expired. Please request a new code.' });
    }

    if (pending.attempts >= 5) {
      await pending.deleteOne();
      return res.status(429).json({ error: 'Maximum verification attempts exceeded. Please register again.' });
    }

    const incomingHash = hashOtp(cleanOtp, cleanEmail);
    if (!safeCompareHex(incomingHash, pending.otpHash)) {
      pending.attempts += 1;
      await pending.save();
      const remaining = Math.max(0, 5 - pending.attempts);
      return res.status(400).json({ error: `Invalid OTP. ${remaining} attempt(s) remaining.` });
    }

    // Prevent duplicate creation race condition
    const alreadyExists = await User.findOne({ email: cleanEmail });
    if (alreadyExists) {
      await pending.deleteOne();
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const user = await User.create({
      name: pending.name,
      email: pending.email,
      passwordHash: pending.passwordHash,
      role: 'student',
      subjects: [],
      exams: [],
      studyStreak: 0,
    });

    await generateOrAdaptStudyPlan(user._id, 'Initial study plan created on verified registration').catch(() => {});
    await pending.deleteOne();

    const token = signToken(user);
    res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

async function resendOtp(req, res, next) {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Email is required.' });
    }
    const cleanEmail = String(email).toLowerCase().trim();
    const pending = await PendingRegistration.findOne({ email: cleanEmail });
    if (!pending) {
      return res.status(404).json({ error: 'No pending registration found for this email.' });
    }

    if (pending.resendCooldownUntil > new Date()) {
      const waitSec = Math.ceil((pending.resendCooldownUntil - Date.now()) / 1000);
      return res.status(429).json({ error: `Please wait ${waitSec}s before resending OTP.` });
    }
    if (pending.requestCount >= 5) {
      return res.status(429).json({ error: 'Too many OTP requests. Please try again later.' });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    await sendOtpEmail(cleanEmail, otp);

    pending.otpHash = hashOtp(otp, cleanEmail);
    pending.otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
    pending.attempts = 0;
    pending.resendCooldownUntil = new Date(Date.now() + 60 * 1000);
    pending.requestCount += 1;
    await pending.save();

    res.json({ message: 'OTP resent successfully', expiresInSeconds: 300, cooldownSeconds: 60 });
  } catch (err) {
    next(err);
  }
}

async function getExams(req, res, next) {
  try {
    const user = await User.findById(req.user._id).select('exams examDate subjects').lean();
    let exams = user?.exams || [];
    if (exams.length === 0 && user?.examDate) {
      exams = [
        {
          _id: 'legacy-exam',
          subjectName: (user.subjects && user.subjects[0]) || 'Upcoming Exam',
          examDate: user.examDate,
        },
      ];
    }
    res.json({ exams });
  } catch (err) {
    next(err);
  }
}

async function addExam(req, res, next) {
  try {
    const { subjectName, examDate } = req.body || {};
    if (!subjectName || !String(subjectName).trim() || !examDate) {
      return res.status(400).json({ error: 'subjectName and examDate are required.' });
    }
    const parsedDate = new Date(examDate);
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: 'Invalid examDate.' });
    }
    const todayLocal = getLocalDateKey(new Date(), extractTimezoneOffset(req));
    const examLocal = String(examDate).slice(0, 10);
    if (examLocal < todayLocal) {
      return res.status(400).json({ error: 'Exam date cannot be in the past.' });
    }

    const user = await User.findById(req.user._id);
    if (!user.exams) user.exams = [];
    user.exams.push({ subjectName: String(subjectName).trim(), examDate: parsedDate });
    await user.save();

    res.status(201).json({ exams: user.exams });
  } catch (err) {
    next(err);
  }
}

async function updateExam(req, res, next) {
  try {
    const { subjectName, examDate } = req.body || {};
    const user = await User.findById(req.user._id);
    const exam = user.exams.id(req.params.examId);
    if (!exam) return res.status(404).json({ error: 'Exam not found.' });

    if (subjectName !== undefined) exam.subjectName = String(subjectName).trim();
    if (examDate !== undefined) {
      const parsedDate = new Date(examDate);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ error: 'Invalid examDate.' });
      }
      const todayLocal = getLocalDateKey(new Date(), extractTimezoneOffset(req));
      const examLocal = String(examDate).slice(0, 10);
      if (examLocal < todayLocal) {
        return res.status(400).json({ error: 'Exam date cannot be in the past.' });
      }
      exam.examDate = parsedDate;
    }
    await user.save();
    res.json({ exams: user.exams });
  } catch (err) {
    next(err);
  }
}

async function deleteExam(req, res, next) {
  try {
    const user = await User.findById(req.user._id);
    const exam = user.exams.id(req.params.examId);
    if (!exam) return res.status(404).json({ error: 'Exam not found.' });

    exam.deleteOne();
    if (user.exams.length === 0) {
      user.examDate = undefined;
    }
    await user.save();
    res.json({ exams: user.exams });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  getMe,
  updatePreferences,
  getExams,
  addExam,
  updateExam,
  deleteExam,
  sendOtp,
  verifyOtp,
  resendOtp,
  signToken,
  sanitizeUser,
};
