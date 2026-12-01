// All SQL for event evaluations (FR-EVL-01/02). Results are averages and comments only:
// no query below returns who wrote an evaluation.
const pool = require('../db');

// The three fixed questions (default, C42): [column, wording]
const QUESTIONS = [
  ['rating_content', 'The activity was useful to me'],
  ['rating_organization', 'It was well organized'],
  ['rating_venue', 'The venue and time were suitable']
];

// Only an attendee of a COMPLETED event may evaluate it; UNIQUE (event_id, user_id) blocks a second one.
// Returns 'ok', 'not_allowed' or 'duplicate'.
async function create(eventId, userId, ratings, comment) {
  try {
    const [result] = await pool.query(
      `INSERT INTO event_evaluations (event_id, user_id, rating_content, rating_organization, rating_venue, comment)
       SELECT e.id, a.user_id, ?, ?, ?, ?
       FROM events e JOIN event_attendance a ON a.event_id = e.id AND a.user_id = ?
       WHERE e.id = ? AND e.status = 'completed'`,
      [ratings.rating_content, ratings.rating_organization, ratings.rating_venue, comment, userId, eventId]
    );
    return result.affectedRows === 1 ? 'ok' : 'not_allowed';
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return 'duplicate';
    throw err;
  }
}

async function hasEvaluated(eventId, userId) {
  const [rows] = await pool.query('SELECT id FROM event_evaluations WHERE event_id = ? AND user_id = ?', [eventId, userId]);
  return rows.length > 0;
}

// Averages per question and the comments, newest first (no names)
async function summary(eventId) {
  const [[totals]] = await pool.query(
    `SELECT COUNT(*) AS responses,
            ROUND(AVG(rating_content), 1) AS rating_content,
            ROUND(AVG(rating_organization), 1) AS rating_organization,
            ROUND(AVG(rating_venue), 1) AS rating_venue,
            (SELECT COUNT(*) FROM event_attendance WHERE event_id = ?) AS attendees
     FROM event_evaluations WHERE event_id = ?`,
    [eventId, eventId]
  );
  const [comments] = await pool.query(
    `SELECT comment, created_at FROM event_evaluations
     WHERE event_id = ? AND comment IS NOT NULL ORDER BY created_at DESC`,
    [eventId]
  );
  return { ...totals, responses: Number(totals.responses), attendees: Number(totals.attendees), comments };
}

module.exports = { QUESTIONS, create, hasEvaluated, summary };
