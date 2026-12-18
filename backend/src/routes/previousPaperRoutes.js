const express = require('express');
const {
  uploadPreviousPapers,
  getPreviousPapersDashboard,
  updateQuestion,
  deletePreviousPaper,
  generateAnswerForQuestion,
  runPracticeSession,
} = require('../controllers/previousPaperController');
const { authenticate } = require('../middleware/auth');
const { uploadMaterialPdf } = require('../middleware/upload');

const router = express.Router();

router.post('/upload', authenticate, uploadMaterialPdf.array('files', 10), uploadPreviousPapers);
router.get('/', authenticate, getPreviousPapersDashboard);
router.patch('/:paperId/questions/:questionId', authenticate, updateQuestion);
router.delete('/:paperId', authenticate, deletePreviousPaper);
router.post('/:paperId/questions/:questionId/answer', authenticate, generateAnswerForQuestion);
router.post('/practice', authenticate, runPracticeSession);

module.exports = router;
