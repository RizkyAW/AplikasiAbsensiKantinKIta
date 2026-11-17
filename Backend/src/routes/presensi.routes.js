const router = require('express').Router();
const { auth } = require('../middleware/auth');
const { parsePhoto } = require('../utils/photo');
const { clockIn, clockOut, today, history } = require('../controllers/presensi.controller');

router.use(auth);
router.post('/clock-in', parsePhoto, clockIn);
router.post('/clock-out', clockOut);
router.get('/today', today);
router.get('/history', history);

module.exports = router;
