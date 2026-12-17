const express = require('express');
const {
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
router.get('/exams', authenticate, getExams);
router.post('/exams', authenticate, addExam);
router.patch('/exams/:examId', authenticate, updateExam);
router.delete('/exams/:examId', authenticate, deleteExam);

module.exports = router;
