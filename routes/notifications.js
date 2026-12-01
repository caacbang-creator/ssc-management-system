// The logged-in user's own notifications (FR-NOT-02). Mounted in app.js with requireLogin.
// Every query uses req.user.id, so nobody can read or mark another person's notifications.
const express = require('express');
const notificationModel = require('../models/notificationModel');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const notifications = await notificationModel.listForUser(req.user.id);
    res.render('notifications/index', { title: 'Notifications', notifications });
  } catch (err) {
    next(err);
  }
});

// Marking as read changes data, so it is a POST (never a link)
router.post('/read-all', async (req, res, next) => {
  try {
    await notificationModel.markAllRead(req.user.id);
    req.session.flash = { type: 'success', message: 'All notifications marked as read.' };
    res.redirect(303, '/notifications');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
