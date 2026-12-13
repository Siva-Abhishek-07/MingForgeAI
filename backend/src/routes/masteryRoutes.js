const express = require('express');
const { getMastery, getMasteryBySubject, getConceptGraph } = require('../controllers/masteryController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticate, getMastery);
router.get('/graph', authenticate, getConceptGraph);
router.get('/:subjectId', authenticate, getMasteryBySubject);

module.exports = router;
