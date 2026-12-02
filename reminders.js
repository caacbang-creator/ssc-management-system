// Day-before event reminders (C49). Every hour the server looks for registrations for an event
// happening tomorrow that have not been reminded yet, and tells each student once (in-app + e-mail).
// Like notify.js it never throws: a failed run is only logged and the next hour tries again.
// C65: the same hourly run also reminds org Presidents about the accreditation deadline and about
// uploaded documents that are about to expire. reminder_log (UNIQUE) makes each reminder go out once.
const eventModel = require('./models/eventModel');
const accreditationModel = require('./models/accreditationModel');
const { schoolYearOf } = require('./models/orgMemberModel');
const { PUBLIC_STATUSES } = require('./models/organizationModel');
const { notify } = require('./notify');

const DEADLINE_DAYS = [7, 1];   // remind this many days before the deadline
const EXPIRY_DAYS = 7;          // remind when a document expires within this many days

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

// Accreditation deadline and expiring documents (C65). Returns how many reminders were sent.
async function sendAccreditationReminders() {
  let sent = 0;
  try {
    await require('./models/schoolYearModel').refresh();   // C81: the year the SASO head started
    const schoolYear = schoolYearOf();
    const deadline = await accreditationModel.findDeadline(schoolYear);
    // Two reminders: one when 7 or fewer days are left, one when 1 or fewer (0 = today).
    // The reference holds the due date, so if SASO moves the deadline the reminders go out again.
    const daysLeft = deadline ? Number(deadline.days_left) : -1;
    if (daysLeft >= 0 && daysLeft <= DEADLINE_DAYS[0]) {
      const tier = daysLeft <= DEADLINE_DAYS[1] ? DEADLINE_DAYS[1] : DEADLINE_DAYS[0];
      for (const t of await accreditationModel.listDeadlineTargets(schoolYear, PUBLIC_STATUSES)) {
        if (!(await accreditationModel.logReminder('accreditation_deadline', `${schoolYear}:${deadline.due_date}:${tier}`, t.user_id))) continue;
        const when = daysLeft === 0 ? 'today' : `in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
        await notify(t.user_id, `Reminder: the ${t.acronym} accreditation is due ${when}.`, '/manage/accreditation', [
          'Upload every document and send the application to SASO before the deadline.'
        ]);
        sent += 1;
      }
    }
    for (const d of await accreditationModel.listExpiringFiles(EXPIRY_DAYS, schoolYear)) {
      if (!(await accreditationModel.logReminder('document_expiry', `${d.item_id}:${d.valid_until}`, d.user_id))) continue;
      await notify(d.user_id, `${d.acronym}: "${d.label}" expires soon.`, '/manage/accreditation', [
        `It is valid until ${d.valid_until}. Upload a renewed copy when the application is open for changes, or talk to SASO.`
      ]);
      sent += 1;
    }
  } catch (err) {
    console.error(`[reminders] accreditation failed: ${err.message}`);
  }
  return sent;
}

async function runAll() {
  await sendEventReminders();
  await sendAccreditationReminders();
}

function startReminders() {
  runAll();
  const timer = setInterval(runAll, 60 * 60 * 1000);
  timer.unref();   // never keeps the process alive on its own
}

module.exports = { sendEventReminders, sendAccreditationReminders, startReminders, formatTime };
