const express = require('express');
const { getStudents, getAnalytics, reviewApproval } = require('../controllers/teacherController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate, authorizeRoles('teacher'));
router.get('/students', getStudents);
router.get('/analytics', getAnalytics);
router.patch('/approvals/:id', reviewApproval);

module.exports = router;
