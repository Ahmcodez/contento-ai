const express = require('express');
const validate = require('../middleware/validate');
const controller = require('../controllers/blog.controller');
const { listQuery, slugParam } = require('../validation/blogSchemas');

// Public: what the website's blog pages read. Only live (published, not scheduled for later) posts.
const router = express.Router();
router.get('/posts', validate(listQuery), controller.listPublic);
router.get('/posts/:slug', validate(slugParam), controller.getPublic);

module.exports = router;
