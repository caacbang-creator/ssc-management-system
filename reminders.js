// Day-before event reminders (C49). Every hour the server looks for registrations for an event
// happening tomorrow that have not been reminded yet, and tells each student once (in-app + e-mail).
// Like notify.js it never throws: a failed run is only logged and the next hour tries again.
const eventModel = require('./models/eventModel');
const { notify } = require('./notify');

function formatTime(t) {
  if (!t) return '';
  const [h, m] = String(t).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

// Returns how many reminders were sent (the tests call it directly)
async function sendEventReminders() {
  let sent = 0;
  try {
    for (const r of await eventModel.listDueReminders()) {
      if (!(await eventModel.markReminded(r.id))) continue;   // another run already took it
      await notify(r.user_id, `Reminder: ${r.title} is tomorrow.`, `/events/${r.event_id}`, [
        `${r.org_acronym} event, ${formatTime(r.start_time)}${r.venue ? ` at ${r.venue}` : ''}.`,
        "Can't come any more? Cancel on the event page so a student on the waitlist gets your spot."
      ]);
      sent += 1;
    }
  } catch (err) {
    console.error(`[reminders] failed: ${err.message}`);
  }
  return sent;
}

function startReminders() {
  sendEventReminders();
  const timer = setInterval(sendEventReminders, 60 * 60 * 1000);
  timer.unref();   // never keeps the process alive on its own
}

module.exports = { sendEventReminders, startReminders, formatTime };
