const express = require('express');
const { generatePlan, getPlan, toggleTask, rescheduleTask } = require('../controllers/plannerController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/generate', authenticate, generatePlan);
router.get('/', authenticate, getPlan);
router.patch('/tasks/:id', authenticate, toggleTask);
router.patch('/tasks/:id/reschedule', authenticate, rescheduleTask);

module.exports = router;
