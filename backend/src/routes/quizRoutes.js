const express = require('express');
const { generateQuiz, getQuizzes, getQuizById, submitAnswer } = require('../controllers/quizController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/generate', authenticate, generateQuiz);
router.get('/', authenticate, getQuizzes);
router.get('/:id', authenticate, getQuizById);
router.post('/:id/submit', authenticate, submitAnswer);

module.exports = router;
