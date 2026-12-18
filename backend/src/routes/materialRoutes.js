const express = require('express');
const {
  uploadMaterial,
  getMaterials,
  deleteMaterial,
  getSubjectsAndConcepts,
  generateFlashcards,
  searchTextbook,
  linkTextbook,
} = require('../controllers/materialController');
const { authenticate } = require('../middleware/auth');
const { uploadMaterialPdf } = require('../middleware/upload');

const router = express.Router();

router.post('/upload', authenticate, uploadMaterialPdf.single('file'), uploadMaterial);
router.post('/search-textbook', authenticate, searchTextbook);
router.post('/link-textbook', authenticate, linkTextbook);
router.post('/flashcards', authenticate, generateFlashcards);
router.get('/', authenticate, getMaterials);
router.get('/meta/subjects', authenticate, getSubjectsAndConcepts);
router.delete('/:id', authenticate, deleteMaterial);

module.exports = router;
