const express = require('express');
const {
  createGeneratedMindMap,
  expandBranch,
  saveMindMap,
  getSavedMindMaps,
  deleteMindMap,
} = require('../controllers/mindMapController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);
router.post('/generate', createGeneratedMindMap);
router.post('/expand', expandBranch);
router.post('/', saveMindMap);
router.get('/', getSavedMindMaps);
router.delete('/:id', deleteMindMap);

module.exports = router;
