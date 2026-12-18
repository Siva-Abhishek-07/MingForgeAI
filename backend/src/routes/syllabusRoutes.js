const express = require('express');
const {
  uploadSyllabus,
  listSyllabi,
  getSyllabusById,
  deleteSyllabus,
  saveSelectedTopics,
  getSelectedTopics,
  getPaginatedSubtopics,
  addCustomSubtopic,
  getOrInferSubtopics,
  explainSubtopic,
  checkUnderstanding,
  runSubtopicAction,
  recordSubtopicQuizAttempt,
  previewTextbook,
  generateShortNotes,
  reviewSyllabus,
  saveHierarchySelections,
  uploadTextbookPdf,
  saveLearningProgress,
} = require('../controllers/syllabusController');
const { authenticate } = require('../middleware/auth');
const { uploadSyllabusPdf, uploadMaterialPdf } = require('../middleware/upload');

const router = express.Router();

router.post('/upload', authenticate, uploadSyllabusPdf.single('file'), uploadSyllabus);
router.get('/', authenticate, listSyllabi);
router.get('/:id', authenticate, getSyllabusById);
router.delete('/:id', authenticate, deleteSyllabus);
router.patch('/:id/review', authenticate, reviewSyllabus);
router.patch('/:id/selections', authenticate, saveHierarchySelections);
router.post('/:id/textbooks/upload', authenticate, uploadMaterialPdf.single('file'), uploadTextbookPdf);
router.patch('/:id/progress', authenticate, saveLearningProgress);
router.patch('/:id/selected-topics', authenticate, saveSelectedTopics);
router.get('/:id/selected', authenticate, getSelectedTopics);
router.post('/:id/textbook-preview', authenticate, previewTextbook);
router.post('/:id/short-notes', authenticate, generateShortNotes);
router.get('/:id/topics/:topicId/subtopics', authenticate, getPaginatedSubtopics);
router.post('/:id/topics/:topicId/subtopics/custom', authenticate, addCustomSubtopic);
router.post('/:id/topics/:topicId/subtopics/action', authenticate, runSubtopicAction);
router.post('/:id/topics/:topicId/subtopics/quiz-answer', authenticate, recordSubtopicQuizAttempt);
router.post('/:id/subtopics', authenticate, getOrInferSubtopics);
router.post('/:id/explain', authenticate, explainSubtopic);
router.post('/:id/check-understanding', authenticate, checkUnderstanding);

module.exports = router;
