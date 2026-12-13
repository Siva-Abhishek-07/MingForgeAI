const express = require('express');
const { generatePlan, getPlan, toggleTask } = require('../controllers/plannerController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/generate', authenticate, generatePlan);
router.get('/', authenticate, getPlan);
router.patch('/tasks/:id', authenticate, toggleTask);

module.exports = router;
