// All SQL for school_year_setting (C81): the school year the SASO head has started.
// With no row, the school year changes by itself on June 1 (schoolYearOf in orgMemberModel).
// refresh() copies the saved year into orgMemberModel, which every page uses through schoolYearOf().
const pool = require('../db');
const { setActiveSchoolYear } = require('./orgMemberModel');

async function find() {
  const [rows] = await pool.query(
    `SELECT s.school_year, s.started_at, CONCAT(u.first_name, ' ', u.last_name) AS started_by_name
     FROM school_year_setting s LEFT JOIN users u ON u.id = s.started_by WHERE s.id = 1`
  );
  return rows[0] || null;
}

async function refresh() {
  const [rows] = await pool.query('SELECT school_year FROM school_year_setting WHERE id = 1');
  setActiveSchoolYear(rows[0] ? rows[0].school_year : null);
}

// Runs before loadUser on every request, so a change by the SASO head is seen at once by everyone
async function refreshMiddleware(req, res, next) {
  try {
    await refresh();
    next();
  } catch (err) {
    next(err);
  }
}

// The SASO head starts a school year (the route allows only the one after the current year).
// One row, id = 1: the first start inserts it, every later one replaces it.
async function start(schoolYear, userId) {
  await pool.query(
    `INSERT INTO school_year_setting (id, school_year, started_by, started_at) VALUES (1, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE school_year = VALUES(school_year), started_by = VALUES(started_by), started_at = NOW()`,
    [schoolYear, userId]
  );
  await refresh();
}

module.exports = { find, refresh, refreshMiddleware, start };
