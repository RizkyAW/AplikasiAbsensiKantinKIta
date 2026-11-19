const router = require('express').Router();
const { auth } = require('../middleware/auth');
const { loginRateLimit } = require('../utils/rateLimit');
const { login, me, updateMe, logout } = require('../controllers/auth.controller');

router.post('/login', loginRateLimit(), login);
router.get('/me', auth, me);
router.patch('/me', auth, updateMe);
router.post('/logout', auth, logout);

module.exports = router;
