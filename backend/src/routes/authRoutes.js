const express = require('express');
const { register, login, getMe, updatePreferences } = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.get('/me', authenticate, getMe);
router.patch('/preferences', authenticate, updatePreferences);

module.exports = router;
