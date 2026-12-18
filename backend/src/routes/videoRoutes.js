const express = require('express');
const multer = require('multer');
const {
  createGeneratedVideo,
  saveVideoOverview,
  getSavedVideos,
  deleteVideo,
  createVideoJob,
  getVideoJobStatus,
  getVideoAsset,
} = require('../controllers/videoController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
const assetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

router.use(authenticate);
router.post('/jobs', assetUpload.array('assets', 4), createVideoJob);
router.get('/jobs/:jobId', getVideoJobStatus);
router.get('/assets/:filename', getVideoAsset);
router.post('/generate', createGeneratedVideo);
router.post('/', saveVideoOverview);
router.get('/', getSavedVideos);
router.delete('/:id', deleteVideo);

module.exports = router;
