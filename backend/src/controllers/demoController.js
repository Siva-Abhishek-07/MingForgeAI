const User = require('../models/User');
const { seedDemoData } = require('../services/demoSeedService');
const { signToken, sanitizeUser } = require('./authController');

async function loadDemo(req, res, next) {
  try {
    const reset = Boolean(req.body?.reset);
    const result = await seedDemoData({ reset });
    res.json({
      message: 'Hackathon demo data ready.',
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

async function demoLogin(req, res, next) {
  try {
    const { role = 'student' } = req.body;
    await seedDemoData({ reset: false });

    const email = role === 'teacher' ? 'prof.sharma@mindforge.ai' : 'aarav@mindforge.ai';
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(500).json({ error: 'Failed to load demo account.' });
    }

    const token = signToken(user);
    res.json({
      token,
      user: sanitizeUser(user),
      demoCredentials: { email, role: user.role },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  loadDemo,
  demoLogin,
};
