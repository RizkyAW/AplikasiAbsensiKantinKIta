const router = require('express').Router();
const { auth } = require('../middleware/auth');
const { parsePhoto } = require('../utils/photo');
const { enroll, status, remove } = require('../controllers/face.controller');

router.use(auth);
router.post('/enroll', parsePhoto, enroll);
router.get('/status', status);
router.delete('/enroll', remove);

module.exports = router;
