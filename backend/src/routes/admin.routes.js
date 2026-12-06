const express = require('express');
const requireAdminKey = require('../middleware/requireAdminKey');
const adminController = require('../controllers/admin.controller');
const blogController = require('../controllers/blog.controller');
const validate = require('../middleware/validate');
const { adminLimiter } = require('../middleware/rateLimiter');
const { createBody, updateBody, idParam } = require('../validation/blogSchemas');

const router = express.Router();

// The limiter runs first so guessing the admin key is slow; the key check is constant-time as well.
router.use(adminLimiter);
router.use(requireAdminKey);
router.get('/queues', adminController.getQueueSummary);

// Blog admin: everything the admin panel does.
router.get('/blog/posts', blogController.adminList);
router.get('/blog/posts/:id', validate(idParam), blogController.adminGet);
router.post('/blog/posts', validate(createBody), blogController.adminCreate);
router.put('/blog/posts/:id', validate(updateBody), blogController.adminUpdate);
router.delete('/blog/posts/:id', validate(idParam), blogController.adminDelete);

module.exports = router;
