const express = require('express');
const {
  submitTextbook,
  listApprovedTextbooks,
  listMySubmissions,
  listAdminTextbooks,
  approveAndIndexTextbook,
  rejectTextbook,
  editTextbookMetadata,
  archiveOrDeleteTextbook,
  retryProcessingJob,
  getJobStatus,
  getDiagramImage,
  getTextbookReader,
  getTextbookPdf,
} = require('../controllers/textbookController');
const { authenticate, authorizeRoles } = require('../middleware/auth');
const { uploadMaterialPdf } = require('../middleware/upload');

const router = express.Router();

// Student & Admin shared library & submissions
router.get('/library', authenticate, listApprovedTextbooks);
router.get('/my-submissions', authenticate, listMySubmissions);
router.post('/submit', authenticate, uploadMaterialPdf.single('file'), submitTextbook);
router.get('/jobs/:jobId', authenticate, getJobStatus);
router.get('/diagrams/:diagramId/image', authenticate, getDiagramImage);
router.get('/:id/reader', authenticate, getTextbookReader);
router.get('/:id/pdf', authenticate, getTextbookPdf);

// Admin-only textbook management & publishing
router.get('/admin/all', authenticate, authorizeRoles('admin'), listAdminTextbooks);
router.post('/:id/approve', authenticate, authorizeRoles('admin'), approveAndIndexTextbook);
router.post('/:id/reject', authenticate, authorizeRoles('admin'), rejectTextbook);
router.patch('/:id', authenticate, authorizeRoles('admin'), editTextbookMetadata);
router.delete('/:id', authenticate, authorizeRoles('admin'), archiveOrDeleteTextbook);
router.post('/:id/retry', authenticate, authorizeRoles('admin'), retryProcessingJob);

module.exports = router;
