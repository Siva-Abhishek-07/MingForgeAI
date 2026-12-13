const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Subject = require('../models/Subject');
const { getJwtSecret } = require('../middleware/auth');
const { generateOrAdaptStudyPlan } = require('../services/plannerService');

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
      role = 'student',
      subjects = [],
      examDate,
      availableStudyHoursPerDay = 3,
      preferredLanguage = 'English',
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
    if (password.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(password)) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters and include both a letter and a number.',
      });
    }
    const hours = Number(availableStudyHoursPerDay);
    if (Number.isNaN(hours) || hours < 0.5 || hours > 16) {
      return res.status(400).json({ error: 'Available study hours per day must be between 0.5 and 16.' });
    }
    if (examDate) {
      const parsedDate = new Date(examDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate < today) {
        return res.status(400).json({ error: 'Target exam date cannot be in the past.' });
      }
    }
    if (!['English', 'Telugu', 'Hindi'].includes(preferredLanguage)) {
      return res.status(400).json({ error: 'Preferred language must be English, Telugu, or Hindi.' });
    }

    const existing = await User.findOne({ email: cleanEmail });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const parsedSubjects = Array.isArray(subjects)
      ? subjects
      : String(subjects)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      role: role === 'teacher' ? 'teacher' : 'student',
      subjects: parsedSubjects.length ? parsedSubjects : ['Data Structures & Algorithms'],
      examDate: examDate ? new Date(examDate) : new Date(Date.now() + 21 * 86400000),
      availableStudyHoursPerDay: Number(availableStudyHoursPerDay) || 3,
      preferredLanguage,
      studyStreak: 1,
    });

    if (user.role === 'student') {
      for (const sName of user.subjects) {
        await Subject.create({
          name: sName,
          userId: user._id,
          examDate: user.examDate,
        });
      }
      await generateOrAdaptStudyPlan(user._id, 'Initial study plan created on registration').catch(() => {});
    }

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
    if (preferredLanguage) user.preferredLanguage = preferredLanguage;
    if (availableStudyHoursPerDay) user.availableStudyHoursPerDay = Number(availableStudyHoursPerDay);
    if (examDate) user.examDate = new Date(examDate);
    if (Array.isArray(subjects)) user.subjects = subjects;
    await user.save();

    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  getMe,
  updatePreferences,
  signToken,
  sanitizeUser,
};
