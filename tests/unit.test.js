// Unit tests: small functions with no HTTP request.
const { app, pool, resetDatabase } = require('./helpers');
const { schoolYearOf } = require('../models/orgMemberModel');
const { csrfMatches, loginLimiter } = require('../middleware/security');
const userModel = require('../models/userModel');
const { PUBLIC_STATUSES } = require('../models/organizationModel');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('schoolYearOf (a school year runs June to May)', () => {
  it('June starts the new school year', () => {
    expect(schoolYearOf(new Date(2026, 5, 1))).toBe('2026-2027');
  });
  it('May still belongs to the previous school year', () => {
    expect(schoolYearOf(new Date(2027, 4, 31))).toBe('2026-2027');
  });
  it('January belongs to the school year that started the June before', () => {
    expect(schoolYearOf(new Date(2027, 0, 15))).toBe('2026-2027');
  });
});

describe('pctClass (bar sizes without inline styles)', () => {
  const pctClass = app.locals.pctClass;
  it('rounds to the nearest 5%', () => {
    expect(pctClass(47)).toBe('pct-45');
    expect(pctClass(48)).toBe('pct-50');
  });
  it('keeps values between 0 and 100', () => {
    expect(pctClass(-20)).toBe('pct-0');
    expect(pctClass(250)).toBe('pct-100');
    expect(pctClass('abc')).toBe('pct-0');
  });
});

describe('csrfMatches', () => {
  const token = 'a'.repeat(64);
  it('accepts the session token', () => {
    expect(csrfMatches({ session: { csrfToken: token }, body: { _csrf: token } })).toBe(true);
  });
  it('refuses a missing, wrong or shorter token', () => {
    expect(csrfMatches({ session: { csrfToken: token }, body: {} })).toBe(false);
    expect(csrfMatches({ session: { csrfToken: token }, body: { _csrf: 'b'.repeat(64) } })).toBe(false);
    expect(csrfMatches({ session: { csrfToken: token }, body: { _csrf: 'a' } })).toBe(false);
  });
  it('refuses when the session has no token yet', () => {
    expect(csrfMatches({ session: {}, body: { _csrf: '' } })).toBe(false);
  });
});

describe('loginLimiter', () => {
  const req = { ip: '203.0.113.9' };
  it('blocks the 6th try on one account after 5 failures', () => {
    for (let i = 0; i < 5; i++) {
      expect(loginLimiter.blockedMinutes(req, 'unit@my.cspc.edu.ph')).toBe(0);
      loginLimiter.fail(req, 'unit@my.cspc.edu.ph');
    }
    expect(loginLimiter.blockedMinutes(req, 'unit@my.cspc.edu.ph')).toBeGreaterThan(0);
  });
  it('does not block another account from the same IP yet', () => {
    expect(loginLimiter.blockedMinutes(req, 'other@my.cspc.edu.ph')).toBe(0);
  });
});

describe('organization visibility', () => {
  it('active, probation and suspended organizations are public (C66); pending and inactive are not', () => {
    expect(PUBLIC_STATUSES).toEqual(['active', 'probation', 'suspended']);
  });
});

describe('orgMemberModel.setPosition: "president" is never given here (checked in the SQL too)', () => {
  it('refuses the president position even when the route check is skipped', async () => {
    const orgMemberModel = require('../models/orgMemberModel');
    const [rows] = await pool.query("SELECT id FROM org_members WHERE org_id = 1 AND position = 'member' AND status = 'active' LIMIT 1");
    expect(await orgMemberModel.setPosition(1, rows[0].id, 'president')).toBe(0);
    const [after] = await pool.query('SELECT position FROM org_members WHERE id = ?', [rows[0].id]);
    expect(after[0].position).toBe('member');
  });
});

describe('userModel: the last active superadmin is kept (checked in the SQL)', () => {
  it('cannot lock the only active superadmin, even when called directly', async () => {
    const [rows] = await pool.query("SELECT id FROM users WHERE role = 'superadmin' AND is_active = 1");
    expect(rows.length).toBe(1);
    expect(await userModel.setActive(rows[0].id, false)).toBe(0);
    expect(await userModel.setStaffRole(rows[0].id, 'saso_admin')).toBe(0);
  });
});
