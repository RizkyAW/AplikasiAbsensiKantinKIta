const router = require('express').Router();

router.use('/auth', require('./auth.routes'));
router.use('/presensi', require('./presensi.routes'));
router.use('/face', require('./face.routes'));
router.use('/owner', require('./owner.routes'));
router.use('/employees', require('./employee.routes'));

module.exports = router;
