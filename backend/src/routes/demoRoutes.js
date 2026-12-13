const express = require('express');
const { loadDemo, demoLogin } = require('../controllers/demoController');

const router = express.Router();

router.post('/load', loadDemo);
router.post('/login', demoLogin);

module.exports = router;
