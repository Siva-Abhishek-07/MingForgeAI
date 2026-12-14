const express = require('express');
const {
  register,
  login,
  getMe,
  updatePreferences,
  sendOtp,
  verifyOtp,
  resendOtp,
} = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/resend-otp', resendOtp);
router.post('/register', register);
router.post('/login', login);
router.get('/me', authenticate, getMe);
router.patch('/preferences', authenticate, updatePreferences);

module.exports = router;
