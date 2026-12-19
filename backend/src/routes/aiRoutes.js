const express = require('express');
const { explainMistake, diagnosePrerequisites, chatAssistant, generateExamPrepPack } = require('../controllers/aiController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/explain', authenticate, explainMistake);
router.post('/diagnose', authenticate, diagnosePrerequisites);
router.post('/chat', authenticate, chatAssistant);
router.post('/exam-prep', authenticate, generateExamPrepPack);

module.exports = router;
