// All SQL for exam_periods (C86, Student Handbook ch. 6, 3b): "student activities ... shall not be
// conducted during or a week prior to major examinations". SASO staff enter the exam periods.
const pool = require('../db');

const WEEK_BEFORE = 7;

async function listUpcoming() {
  const [rows] = await pool.query(
    `SELECT e.id, e.label, e.start_date, e.end_date, CONCAT(u.first_name, ' ', u.last_name) AS created_by_name
     FROM exam_periods e LEFT JOIN users u ON u.id = e.created_by
     WHERE e.end_date >= CURDATE() - INTERVAL 30 DAY
     ORDER BY e.start_date`
  );
  return rows;
}

// The exam period that blocks this date ('YYYY-MM-DD'): the date is inside it or in the week before it
async function findBlocking(date) {
  const [rows] = await pool.query(
    `SELECT id, label, start_date, end_date FROM exam_periods
     WHERE ? BETWEEN start_date - INTERVAL ${WEEK_BEFORE} DAY AND end_date
     ORDER BY start_date LIMIT 1`,
    [date]
  );
  return rows[0] || null;
}

async function create(label, startDate, endDate, userId) {
  const [result] = await pool.query(
    'INSERT INTO exam_periods (label, start_date, end_date, created_by) VALUES (?, ?, ?, ?)',
    [label, startDate, endDate, userId]
  );
  return result.insertId;
}

async function remove(id) {
  const [result] = await pool.query('DELETE FROM exam_periods WHERE id = ?', [id]);
  return result.affectedRows;
}

module.exports = { WEEK_BEFORE, listUpcoming, findBlocking, create, remove };
