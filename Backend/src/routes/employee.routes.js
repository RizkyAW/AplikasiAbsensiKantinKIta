const router = require('express').Router();
const { auth, owner } = require('../middleware/auth');
const { list, getOne, create, update, setActive, remove } = require('../controllers/employee.controller');

router.use(auth, owner);

router.get('/', list);
router.post('/', create);
router.get('/:id', getOne);
router.put('/:id', update);
router.patch('/:id/active', setActive);
router.delete('/:id', remove);

module.exports = router;
