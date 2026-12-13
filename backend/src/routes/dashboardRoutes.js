const express = require('express');
const { getStudentDashboard } = require('../controllers/dashboardController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticate, getStudentDashboard);

module.exports = router;
