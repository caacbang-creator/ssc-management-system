// Public: one organization's published announcements (no login needed). ?org= picks the
// organization (middleware/publicOrg.js); without it the visitor chooses one first (C46).
const express = require('express');
const announcementModel = require('../models/announcementModel');
const announcementPhotoModel = require('../models/announcementPhotoModel');
const announcementVideoModel = require('../models/announcementVideoModel');
const { publicOrg, useOrg } = require('../middleware/publicOrg');
const { viewerOf } = require('../middleware/auth');

const { sendAttachment } = require('../middleware/attachment');   // C76
const router = express.Router();

// Search and pages (FR-SRC-01): ?q= (up to 80 characters) and ?page= (a whole number)
const PAGE_SIZE = 20;
function readListQuery(query) {
  const q = String(query.q ?? '').trim().slice(0, 80);
  const page = /^[1-9]\d{0,3}$/.test(String(query.page ?? '')) ? Number(query.page) : 1;
  return { q, page, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE };
}


router.get('/', publicOrg, async (req, res, next) => {
  try {
    const { q, page, limit, offset } = readListQuery(req.query);
    const rows = await announcementModel.listPublished(req.publicOrg.id, { q, limit, offset, viewer: viewerOf(req) });
    res.render('announcements/index', {
      title: `${req.publicOrg.acronym} news`, announcements: rows.slice(0, PAGE_SIZE), q, page, hasNext: rows.length > PAGE_SIZE
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
    // Drafts, pending announcements and members-only posts of an organization the viewer is not an
    // active member of (C55) are all "not found": the page does not even admit the post exists
    const announcement = id ? await announcementModel.findPublishedById(id, viewerOf(req)) : null;
    if (!announcement) {
      return res.status(404).render('errors/404', { title: 'Page not found' });
    }
    await useOrg(res, announcement.org_id);
    const photos = await announcementPhotoModel.listForAnnouncement(id);
    const videos = await announcementVideoModel.listForAnnouncement(id);
    res.render('announcements/show', { title: announcement.title, announcement, photos, videos });
  } catch (err) {
    next(err);
  }
});

// C76: the attached file, under the same rules as the post itself (published, live, and members-only
// posts only for members)
router.get('/:id/file', async (req, res, next) => {
  try {
    const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
    const notFound = (r) => r.status(404).render('errors/404', { title: 'Page not found' });
    sendAttachment(res, id ? await announcementModel.findPublishedById(id, viewerOf(req)) : null, notFound);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
