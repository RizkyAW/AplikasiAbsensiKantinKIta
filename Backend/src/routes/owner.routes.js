const router = require('express').Router();
const { auth, owner } = require('../middleware/auth');
const { dashboard, recap, exportCsv, employeeDetail } = require('../controllers/owner.controller');

router.use(auth, owner);

router.get('/dashboard', dashboard);
router.get('/recap', recap);
router.get('/recap/export', exportCsv);
router.get('/employees/:id', employeeDetail);

module.exports = router;
