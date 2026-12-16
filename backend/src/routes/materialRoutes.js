const express = require('express');
const {
  uploadMaterial,
  getMaterials,
  deleteMaterial,
  getSubjectsAndConcepts,
  generateFlashcards,
} = require('../controllers/materialController');
const { authenticate } = require('../middleware/auth');
const { uploadPdf } = require('../middleware/upload');

const router = express.Router();

router.post('/upload', authenticate, uploadPdf.single('file'), uploadMaterial);
router.post('/flashcards', authenticate, generateFlashcards);
router.get('/', authenticate, getMaterials);
router.get('/meta/subjects', authenticate, getSubjectsAndConcepts);
router.delete('/:id', authenticate, deleteMaterial);

module.exports = router;
