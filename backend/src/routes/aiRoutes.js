const express = require('express');
const { explainMistake, diagnosePrerequisites } = require('../controllers/aiController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/explain', authenticate, explainMistake);
router.post('/diagnose', authenticate, diagnosePrerequisites);

module.exports = router;
