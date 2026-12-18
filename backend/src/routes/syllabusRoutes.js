const express = require('express');
const {
  uploadSyllabus,
  listSyllabi,
  getSyllabusById,
  deleteSyllabus,
  getOrInferSubtopics,
  explainSubtopic,
} = require('../controllers/syllabusController');
const { authenticate } = require('../middleware/auth');
const { uploadSyllabusPdf } = require('../middleware/upload');

const router = express.Router();

router.post('/upload', authenticate, uploadSyllabusPdf.single('file'), uploadSyllabus);
router.get('/', authenticate, listSyllabi);
router.get('/:id', authenticate, getSyllabusById);
router.delete('/:id', authenticate, deleteSyllabus);
router.post('/:id/subtopics', authenticate, getOrInferSubtopics);
router.post('/:id/explain', authenticate, explainSubtopic);

module.exports = router;
