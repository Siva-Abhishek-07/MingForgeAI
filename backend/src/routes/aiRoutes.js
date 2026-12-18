const express = require('express');
const { explainMistake, diagnosePrerequisites, chatAssistant } = require('../controllers/aiController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/explain', authenticate, explainMistake);
router.post('/diagnose', authenticate, diagnosePrerequisites);
router.post('/chat', authenticate, chatAssistant);

module.exports = router;
