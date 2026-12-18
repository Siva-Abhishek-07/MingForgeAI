const express = require('express');
const {
  createGeneratedVideo,
  saveVideoOverview,
  getSavedVideos,
  deleteVideo,
} = require('../controllers/videoController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);
router.post('/generate', createGeneratedVideo);
router.post('/', saveVideoOverview);
router.get('/', getSavedVideos);
router.delete('/:id', deleteVideo);

module.exports = router;
