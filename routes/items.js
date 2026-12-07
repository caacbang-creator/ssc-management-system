// Items students can borrow (login required, see app.js).
// C111: /items is the SSC's list (every student may borrow); /items?org=4 is a student council's list,
// which only its active members may borrow from (orgMemberModel.canBorrowFrom). Anyone logged in may LOOK.
const express = require('express');
const itemModel = require('../models/itemModel');
const orgMemberModel = require('../models/orgMemberModel');
const { SSC_ORG_ID } = require('../models/organizationModel');
const { useOrg } = require('../middleware/publicOrg');
const { lendsItems } = require('../middleware/auth');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const raw = req.query.org;
    const orgId = raw === undefined ? SSC_ORG_ID : (/^[1-9]\d{0,9}$/.test(String(raw)) ? Number(raw) : null);
    const org = orgId ? await useOrg(res, orgId) : null;
    // Not a number, not public, or an organization that does not lend items (a club): not found
    if (!org || !lendsItems(org)) return res.status(404).render('errors/404', { title: 'Page not found' });
    const items = await itemModel.listAll(org.id);
    const canBorrow = await orgMemberModel.canBorrowFrom(org.id, req.user.id);
    // The "Manage items" button: only for that organization's Property Custodian or President
    const managePositions = ['property_custodian', 'president'];
    const canManage = (org.id === SSC_ORG_ID && managePositions.includes(req.sscPosition))
      || (req.org && req.org.id === org.id && managePositions.includes(req.org.position));
    res.render('items/index', { title: `Items you can borrow from ${org.acronym}`, items, org, canBorrow, canManage });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
