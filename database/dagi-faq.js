// DAGI's starter FAQ and tutorials (C90, C113). SASO staff can edit every entry in SASO > DAGI questions and FAQ.
// Each entry: [key, kind, question, answer, keywords, link, parentKey]. parentKey makes the entry a follow-up:
// DAGI offers it as a button after the parent's answer, and matches short follow-up questions to it first.
// Tutorials: one step per line ("\n" between steps).
//
// Used two ways:
//   - database/seed.js inserts every entry (fresh databases);
//   - "node database/dagi-faq.js" adds to an existing database (the live one) only the entries whose question
//     is not there yet, so SASO's own edits are never overwritten. Run it once after deploying C113.
const ENTRIES = [
  // ---------- About DAGITAB, SASO and the SSC ----------
  ['about-dagitab', 'faq', 'What is DAGITAB?',
    'DAGITAB ("spark" in Filipino) is CSPC\'s system for every student organization. Students join organizations, register for events and send concerns; officers run their organization; SASO reviews proposals, financial reports and accreditation in one place. The About DAGITAB page has a short video.',
    'dagitab, about, system, website, app, what is this, purpose, spark', '/welcome', null],
  ['about-saso', 'faq', 'What is SASO?',
    'SASO is the Student Affairs and Services Office. It oversees every student organization in CSPC: it accredits them each school year, approves their activity proposals and acknowledges their financial reports.',
    'saso, student affairs, services office, osa, who approves, oversee', '/dagi#ask-saso', 'about-dagitab'],
  ['about-ssc', 'faq', 'What is the SSC?',
    'The SSC is the Supreme Student Council, the student government of all CSPC students. Besides its own news and events, it runs services for every student: concerns, clearance and SSC appointments, and item borrowing. Its officers are on its organization page.',
    'ssc, supreme student council, student council, student government, ssc officers, ssc president', '/orgs', 'about-dagitab'],
  ['calendar', 'faq', 'Where can I see upcoming activities?',
    'Open Calendar: it shows every published activity of every organization. Open an activity to read the details and register. Your own registrations are in My events.',
    'calendar, upcoming, activities, schedule, events, coming, this week, this month, kalendaryo', '/calendar', null],
  // ---------- Joining an organization ----------
  ['join', 'faq', 'How do I join an organization?',
    'There is no "Join" button. Your college council: you are placed in it when you sign up, and its Governor confirms you; then you are also a member of the SSC. Clubs and other organizations: membership is by invitation. The organization\'s President invites members, and SASO invites its President (or Governor) and officers. You accept or decline in My organizations, under Invitations. Councils and college clubs take only students of their college.',
    'join, member, membership, apply, organization, club, council, become member', '/orgs', null],
  ['join-wait', 'faq', 'How long does it take before my membership is approved?',
    'There is no fixed waiting time: your college council\'s Governor confirms new members after checking your college, program, year and section. You get a notification as soon as they confirm or decline. Until then the council shows "Pending" in My organizations.',
    'how long, wait, waiting, pending, approved, approval, days, still pending, not yet', '/my-organizations', 'join'],
  ['join-many', 'faq', 'Can I join more than one organization?',
    'Yes. You are a member of your college council and of the SSC, and you can also be in any club of your college that invites you. Each organization invites or confirms its own members.',
    'more than one, many, several, multiple, two, other organization, another', '/orgs', 'join'],
  ['join-other-college', 'faq', 'Why can I not join an organization of another college?',
    'College councils and college clubs are only for students of that college (for example, CCS students cannot join a CTHBM club). The SSC is open to every student. Check that your college and program are correct in Settings.',
    'college, department, cannot, restriction, other college, not allowed, ccs, cthbm, ctde, program', '/settings', 'join'],
  ['join-officer', 'faq', 'Can I ask to be an officer?',
    'Officer positions are not asked for; they come by invitation. SASO invites an organization\'s President (or Governor) and officers, and the President can invite a member to an officer position. You accept or decline the invitation in My organizations. Officers are also chosen in the yearly election.',
    'officer, position, president, secretary, treasurer, pro, become officer, run', '/orgs', 'join'],
  ['join-leave', 'faq', 'How do I leave an organization?',
    'Ask your organization\'s President (or Governor). They can remove you from the member list for this school year.',
    'leave, quit, remove, exit, withdraw, unjoin, alis, umalis', '/my-organizations', 'join'],
  ['join-declined', 'faq', 'My membership request was declined. What now?',
    'Ask the organization\'s officers why, for example through the council\'s concerns form. If your college, program, year or section is wrong, ask the SASO office to correct it. The President (or Governor) can then invite you.',
    'declined, rejected, denied, not accepted, refused', '/my-organizations', 'join'],
  ['join-fee', 'faq', 'Do I have to pay a membership fee?',
    'Some organizations have one; it is shown on the organization\'s page under "At a glance". You pay it to the organization\'s Treasurer, who records it. Your dues for this school year are shown on your Profile.',
    'fee, dues, pay, payment, membership fee, contribution, how much, cost', '/profile', 'join'],

  // ---------- Account ----------
  ['register', 'tutorial', 'Tutorial: creating your account',
    'Press "Register" at the top of the page (or "Continue with Google").\nUse your @my.cspc.edu.ph school e-mail and your student number.\nChoose your college, program, year and section.\nFinish and log in. You are placed in your college council as "Pending"; its Governor confirms you, and then you are also a member of the SSC.',
    'register, account, create account, new student, how to, tutorial, new account', '/register', null],
  ['register-email', 'faq', 'Can I register with my personal Gmail?',
    'No. Student accounts use your CSPC school e-mail (@my.cspc.edu.ph). "Continue with Google" works with that school account too.',
    'gmail, personal email, email, yahoo, other email, google', '/register', 'register'],
  ['password', 'faq', 'I forgot my password. What do I do?',
    'On the log-in page, choose "Forgot password", enter your school e-mail, and follow the link sent to your inbox. The link works once, for 30 minutes.',
    'password, forgot, reset, cannot log in, lost password, change password', '/forgot-password', null],
  ['password-no-mail', 'faq', 'I did not get the password reset e-mail.',
    'Wait a few minutes and check your Spam or Promotions folder. Make sure you typed the same school e-mail you registered with. If it still does not come, ask SASO staff for help.',
    'no email, not received, did not get, spam, mail, inbox, nothing came', '/forgot-password', 'password'],
  ['password-change', 'faq', 'How do I change my password?',
    'While logged in, open your Profile and choose "Change password". You type your current password once, then the new one.',
    'change password, new password, update password, security', '/profile/password', 'password'],
  ['two-step', 'faq', 'What is two-step sign-in?',
    'With two-step sign-in on, every sign-in needs your password and a code e-mailed to your school address. The code works once, for 10 minutes. Turn it on in your Profile ("Turn on two-step sign-in"). Never share the code with anyone, not even SASO staff.',
    'two step, two-step, code, verification, otp, sign-in code, 2fa', '/profile', null],
  ['two-step-lost', 'faq', 'I cannot get my two-step sign-in code.',
    'Press "Send a new code" on the code page and check your Spam folder. If you cannot open your school e-mail at all, ask SASO staff: the system administrator can turn two-step sign-in off for your account.',
    'no code, code not received, lost, cannot get code, expired code, resend', '/login', 'two-step'],
  ['stay-signed-in', 'faq', 'What does "Stay signed in" do?',
    'If you tick it when you log in, this browser keeps you logged in for 30 days. Do not tick it on a shared or school computer.',
    'stay signed in, remember me, keep logged in, logged out, session', '/login', 'two-step'],
  ['locked', 'faq', 'My account is locked or I cannot log in.',
    'After too many wrong passwords, log-in is paused for a few minutes; wait and try again, or reset your password. If your account was locked by the system administrator, ask SASO staff.',
    'locked, blocked, cannot log in, cant login, too many tries, disabled, log in problem', '/login', 'password'],
  ['settings', 'faq', 'How do I change my college, program, year or section?',
    'Open Settings from your account menu and update your school details. These decide which organizations you can join. If your department is shown as already set, ask the SASO office to correct it.',
    'settings, program, year, section, college, update, change, course, department', '/settings', null],
  ['photo', 'faq', 'How do I add a profile picture?',
    'Open Settings and go to "Profile picture". Choose a JPG, PNG or WebP picture up to 5 MB and press Upload. It is shown beside your name to everyone. "Remove" goes back to your initials.',
    'profile picture, photo, picture, avatar, upload photo, display picture', '/settings#photo', 'settings'],
  ['photo-rules', 'faq', 'What pictures are not allowed?',
    'Anything not fit for school: nude or sexual pictures, gore or violence, and hateful pictures. Anyone logged in can report a picture; after 3 different people report it, it is hidden until the system administrator checks it and may delete it.',
    'not allowed, rules, inappropriate, report, hidden, under review, bawal', '/privacy', 'photo'],
  ['report', 'faq', 'How do I report an inappropriate photo or video?',
    'Log in, open the photo or video, press "Report" and choose why. Only the system administrator sees your report; the person who uploaded it is not told who you are. One report per person per file.',
    'report, inappropriate, indecent, offensive, nude, violent, flag, photo, video, bastos', null, 'photo'],
  ['my-data', 'faq', 'How do I see or download the data DAGITAB keeps about me?',
    'Open your Profile and press "Download my data": it saves everything DAGITAB stores about you in one file. The Privacy notice explains what is kept and why.',
    'my data, privacy, personal data, download data, data privacy, ra 10173', '/privacy', 'settings'],

  // ---------- Events ----------
  ['event-register', 'faq', 'How do I register for an event?',
    'Open the event and press "Save my spot". Registration is open while the event is published, the date has not passed, and there is space. If it is full you can join the waitlist.',
    'register, event, activity, spot, slot, waitlist, attend, sign up event', '/calendar', null],
  ['event-cancel', 'faq', 'Can I cancel my event registration?',
    'Yes, until the day before the event: open the event and press "Cancel my registration". If there is a waitlist, the first student on it gets your spot.',
    'cancel, cancel registration, cannot attend, not going, remove registration, back out', '/events/my-registrations', 'event-register'],
  ['event-waitlist', 'faq', 'How does the waitlist work?',
    'When an event is full you can join its waitlist. If someone cancels, the first student on the waitlist is registered automatically and gets a notification. You can leave the waitlist at any time.',
    'waitlist, full, waiting list, no slot, no more spot, reserve', '/events/my-registrations', 'event-register'],
  ['event-attendance', 'faq', 'How is my attendance recorded?',
    'At the event, the officers show a 6-character attendance code. Open the event on your phone and enter it while attendance is open. Only registered students can enter it.',
    'attendance, code, present, check in, attended, record', '/events/my-registrations', 'event-register'],
  ['event-certificate', 'faq', 'Where do I get my certificate of participation?',
    'After the event is marked completed, open the event: if your attendance was recorded you can view and download your certificate (PDF).',
    'certificate, cert, participation, proof, download certificate', '/events/my-registrations', 'event-register'],
  ['event-evaluate', 'faq', 'How do I evaluate an event?',
    'If your attendance was recorded, the event page shows "Evaluate". Your answers help the organization plan better activities.',
    'evaluate, evaluation, feedback, rate, survey', '/events/my-registrations', 'event-register'],
  ['field-trip', 'faq', 'What do I need for an off-campus activity or field trip?',
    'Before you can register for an off-campus, overnight, outreach or field-trip activity, upload two documents on the event page: your parent\'s or guardian\'s signed permit and a medical certificate. Each one can be for that activity only or for the whole semester.',
    'parent, permit, consent, medical, certificate, med cert, field trip, off-campus, overnight, outreach, waiver', '/calendar', 'event-register'],
  ['field-trip-tutorial', 'tutorial', 'Tutorial: joining a field trip',
    'Open the field trip in the Calendar.\nUnder "Before you register", upload your parent\'s signed permit.\nUpload your medical certificate.\nPress "Save my spot".\nCome on the day and enter the attendance code the officers show.',
    'field trip, how to, steps, tutorial, permit, medical', '/calendar', 'field-trip'],
  ['field-trip-semester', 'faq', 'Can one parent\'s permit cover the whole semester?',
    'Yes. When you upload the permit or medical certificate, you can mark it as valid for the whole semester, so you do not upload it again for every activity.',
    'semester, whole semester, again, every activity, reuse, same permit', '/calendar', 'field-trip'],

  // ---------- SSC and council services ----------
  ['borrow', 'faq', 'How do I borrow an item?',
    'Open Services > Borrow items (the SSC\'s list), choose the item, then your pick-up date and return date. Officers review your request; when it is approved, pick the item up from the Property Custodian and return it by the date you gave. Your college council may also lend items to its own members.',
    'borrow, item, items, equipment, projector, chair, extension, lend, request item', '/items', null],
  ['borrow-who', 'faq', 'Whose items can I borrow?',
    'Every student can borrow from the SSC. A college council\'s items are only for its own active members, so you borrow from your own college\'s council, not another college\'s.',
    'whose, which organization, other college, council items, ssc items, allowed, department', '/items', 'borrow'],
  ['borrow-status', 'faq', 'How do I know if my borrowing request was approved?',
    'You get a notification when it is approved, not approved (with remarks) or completed. You can also open Services > My requests to see its status.',
    'status, approved, my request, track, pending, not approved, rejected', '/transactions', 'borrow'],
  ['borrow-cancel', 'faq', 'Can I cancel a request?',
    'Yes, while it is still pending: open it in My requests and press Cancel. After officers start reviewing it, ask them instead.',
    'cancel, cancel request, withdraw, remove request', '/transactions', 'borrow'],
  ['borrow-late', 'faq', 'What if I return an item late or it gets damaged?',
    'Return it as soon as you can and tell the Property Custodian what happened. Officers record every return, and a late or damaged item is noted in the borrowing history.',
    'late, overdue, damaged, broken, lost item, return late, sira', '/transactions', 'borrow'],
  ['appointment', 'faq', 'How do I book a clearance or SSC appointment?',
    'Open Services, choose Clearance Appointment or SSC Appointment, and pick a date that is not in the past. Officers review it and you are notified when it is approved.',
    'appointment, clearance, book, schedule, meeting, ssc office, service', '/transactions', null],
  ['appointment-cancel', 'faq', 'Can I cancel my appointment?',
    'Yes, while it is still pending: open it in Services > My requests and press Cancel. After officers start reviewing it, contact the SSC instead.',
    'cancel appointment, cancel, reschedule, cannot come, withdraw appointment', '/transactions', 'appointment'],

  // ---------- Concerns ----------
  ['concern', 'faq', 'How do I send a concern and follow it up?',
    'Log in, open Concerns, choose the council it is for, and fill in the form. You may send it anonymously. You get a reference number (like C-2026-0001); use "Track a concern" with that number to see its status and the response.',
    'concern, complaint, report problem, problem, track, reference, issue, suggestion', '/concerns', null],
  ['concern-anonymous', 'faq', 'If I send a concern anonymously, can anyone see my name?',
    'No. An anonymous concern is saved without your name, so officers cannot see who sent it. Keep your reference number: it is the only way to follow it, and it will not appear in My concerns.',
    'anonymous, name, identity, secret, hidden, who sent, privacy', '/concerns/track', 'concern'],
  ['concern-who', 'faq', 'Who reads my concern?',
    'The officers of the council you chose (its PRO, Vice President and President) read it, update its status and reply.',
    'who reads, who sees, officers, read, handle', '/concerns', 'concern'],
  ['concern-long', 'faq', 'How long before my concern gets a response?',
    'There is no fixed time, but you can see each step: Submitted, Under review, Responded and Resolved. You get a notification when the council answers (unless you sent it anonymously; then check it with your reference number).',
    'how long, response, reply, waiting, no answer, status, days', '/concerns/my', 'concern'],
  ['concern-lost-ref', 'faq', 'I lost my concern reference number.',
    'If you sent it with your name, it is in Concerns > My concerns. An anonymous concern cannot be found again without the number, because it is not linked to you; you may send it again.',
    'lost reference, forgot reference, number, reference number, find concern', '/concerns/my', 'concern'],

  // ---------- Officers: proposals and activities ----------
  ['proposal-docs', 'faq', 'Which documents does an activity proposal need?',
    'Every activity needs the Permission to Conduct form, the adviser\'s signed endorsement, the proposal, the budget, the list of participants, the program, house rules and the Responsibility Acceptance Slip. Off-campus activities also need the CMO 63 form; overnight, outreach and field trips also need the syllabus. SASO approves only when every document is uploaded.',
    'proposal, documents, requirements, activity, permit to conduct, adviser, cmo, syllabus, approval', '/manage/events', null],
  ['proposal-tutorial', 'tutorial', 'Tutorial: from activity proposal to approval',
    'The PRO or President creates the activity in Manage > Events and picks the kind of activity.\nOfficers upload every required document on the activity page.\nThe PRO submits it; the VP for Internal Affairs or the President approves it and sends it to SASO.\nSASO staff review it; the SASO head approves it, and it is published.\nAfter the activity, file the post-activity report (and the safety report for off-campus activities).',
    'proposal, activity, event, how to, steps, tutorial, approval, guide, create event', '/manage/events', 'proposal-docs'],
  ['proposal-days', 'faq', 'How many days before the activity should we send the proposal?',
    'The Student Handbook asks for at least 5 days for on-campus activities, 10 days for off-campus and overnight activities, and 15 days for outreach and field trips. A late proposal is still accepted, but SASO sees that it was filed late.',
    'deadline, days, before, late, filing, how early, how many days, submit', '/manage/events', 'proposal-docs'],
  ['proposal-returned', 'faq', 'SASO returned our proposal. What do we do?',
    'Open the activity: SASO\'s remarks start with "SASO:". It is back in Draft, so fix what they asked, upload any missing document, and submit it again. It goes through your VP or President and then SASO again.',
    'returned, remarks, sent back, rejected, fix, resubmit, again', '/manage/events', 'proposal-docs'],
  ['proposal-who', 'faq', 'Who approves our activity?',
    'Inside your organization, the VP for Internal Affairs or the President approves the PRO\'s draft and sends it to SASO. SASO staff review it and may endorse it; the SASO head gives the final approval, and then it is published.',
    'who approves, approve, approval, saso head, endorse, vp, president', '/manage/events', 'proposal-docs'],
  ['exam-blackout', 'faq', 'Can we hold an activity during exams?',
    'No. Activities cannot be held during major examinations or in the week before them. The event form refuses those dates; see the Calendar for the exam weeks SASO entered.',
    'exam, exams, midterm, finals, blackout, during, not allowed, date', '/calendar', 'proposal-days'],
  ['venue', 'faq', 'How do we book a venue on campus?',
    'Choose the venue when you create the activity. Venues shows each hall\'s open days and hours and what is already booked; DAGITAB refuses a time when the venue is already taken, so choose another time or venue.',
    'venue, gym, auditorium, room, book venue, reserve, hall, place, booked, conflict', '/venues', 'proposal-docs'],
  ['not-accredited', 'faq', 'Why can our organization not send a proposal to SASO?',
    'Only organizations accredited for this school year can send activity proposals to SASO. The President should finish and send the accreditation first (Manage > Accreditation).',
    'accredited, not accredited, cannot send, blocked, saso, cannot submit', '/manage/accreditation', 'proposal-who'],
  ['after-activity', 'faq', 'What happens after an off-campus activity?',
    'Within 5 days, file the post-activity report (what happened and how many attended). The President also files a short safety report: "no incident", or what happened and what was done.',
    'after, post-activity, accomplishment, safety, incident, completed, report after', '/manage/events', null],

  // ---------- Accreditation ----------
  ['accreditation', 'tutorial', 'Tutorial: accreditation step by step',
    'The President opens Manage > Accreditation and starts this school year\'s application.\nEvery officer uploads the required documents (PDF, JPG or PNG).\nThe President checks the list and presses "Send to SASO".\nSASO staff review it; if something is missing it comes back with remarks.\nFix it, send it again, and wait for the SASO head\'s approval.',
    'accreditation, accredited, accredit, get accredited, how to, steps, tutorial, renew, guide', '/manage/accreditation', null],
  ['accreditation-docs', 'faq', 'Which documents does accreditation need?',
    'Nine documents: the constitution and by-laws, the list of officers, the list of members, the adviser\'s letter of acceptance, the plan of activities, last year\'s financial statement, the organizational structure (chart), the minutes of the last general assembly, and last year\'s annual accomplishment report.',
    'documents, requirements, what documents, checklist, constitution, by-laws, adviser letter, list', '/manage/accreditation', 'accreditation'],
  ['accreditation-valid', 'faq', 'How long is accreditation valid?',
    'One school year. Every organization applies again each school year.',
    'valid, validity, how long, expire, every year, renew, again', '/manage/accreditation', 'accreditation'],
  ['accreditation-returned', 'faq', 'Our accreditation was returned. What now?',
    'Read SASO\'s remarks on the accreditation page, upload or replace the documents they asked for, and send it again. The SASO head approves it once every document is in.',
    'returned, remarks, missing, sent back, fix, resubmit', '/manage/accreditation', 'accreditation'],

  // ---------- Financial reports ----------
  ['finance', 'faq', 'How do financial reports work?',
    'The Treasurer writes the report as a draft and submits it. The President sends it to SASO; SASO staff review it (and may endorse it) and the SASO head acknowledges it, which publishes it. Published reports can be read by students who are logged in.',
    'financial report, finance, budget, liquidation, expenses, treasurer, money, funds', '/manage/financial-reports', null],
  ['finance-see', 'faq', 'Where can students see an organization\'s financial reports?',
    'Log in, open the organization\'s page and choose its Documents tab: published financial reports are listed there, with the budget, expenses and remaining balance.',
    'see, view, where, published, transparency, students see, read report', '/orgs', 'finance'],
  ['finance-edit', 'faq', 'Can we edit a financial report after submitting it?',
    'Only a draft can be edited. If the President or SASO returns it, it goes back to draft with remarks; then the Treasurer fixes it and submits it again.',
    'edit, change, correct, mistake, after submit, update report', '/manage/financial-reports', 'finance'],

  // ---------- Elections ----------
  ['vote', 'faq', 'How do I vote in my organization\'s election?',
    'Open your Dashboard: an open election shows "Vote now". Choose one candidate (or Abstain) for each position, tick the box and press "Cast my vote". Only active members vote, once. The election appears when voting starts. Your ballot is secret: only the number of votes is kept. The count is valid when at least 50% + 1 of the members vote.',
    'vote, voting, election, ballot, candidate, elect, poll, botohan', '/elections', null],
  ['vote-results', 'faq', 'When are the election results announced?',
    'After voting ends, the COMELEC certifies the count and the SASO head proclaims the winners. The winners take office when SASO starts the new school year.',
    'results, winners, proclaim, announced, who won, count', '/elections', 'vote'],
  ['vote-who', 'faq', 'Who can vote?',
    'Only active members of that organization for this school year, once each. If you cannot see the election, check that your membership is active in My organizations.',
    'who can vote, eligible, cannot vote, not member, allowed vote', '/my-organizations', 'vote'],
  ['election-tutorial', 'tutorial', 'Tutorial: running an officer election (President or Governor)',
    'Students file their candidacy with SASO.\nThe SASO head creates the election and sets the voting dates (about three weeks before the school year ends). You see nothing until the SASO head hands it to your council; you get a notification.\nOpen Elections in your officer menu (President or Secretary) and enter each candidate SASO approved, with their student number.\nWait for the SASO head to name the 3 COMELEC members.\nThe SASO head checks it and publishes it (until then nobody else sees it); members see it when voting starts.\nAfter voting ends (valid with 50% + 1 turnout), the COMELEC certifies the count and the SASO head proclaims the winners.\nThe winners take office when SASO starts the new school year, after graduation.',
    'election, run election, candidates, ballot, how to, tutorial, governor, president, proclaim', '/manage/elections', 'vote'],

  // ---------- Help ----------
  ['saso-office', 'faq', 'How do I contact SASO?',
    'Ask DAGI first. If DAGI cannot help, log in and use "Ask SASO staff" on the DAGI page: a SASO staff member replies to your notifications. You can also visit the SASO Office at CSPC, Nabua, or download SASO\'s forms from SASO forms.',
    'contact, saso, office, email, talk, staff, help, where is saso', '/dagi#ask-saso', null],
  ['saso-forms', 'faq', 'Where can I download SASO forms?',
    'Open SASO forms in the menu. Every blank form SASO posted is there as a PDF.',
    'forms, form, download, pdf, template, blank form', '/forms', 'saso-office']
];

// C124: answers written before C105 (join requests); a list holds older versions too (before C103 / C113). On an
// existing database refreshOutdated() replaces an answer only while it is still exactly one of these old texts, so
// an answer SASO edited is never overwritten.
const OUTDATED = {
  "join":
    [
      "Open Organizations, choose the organization, and press \"Join\". You can also ask for an officer position there. The organization's President (or Governor) approves your request. Councils and college clubs accept only students of their college; the SSC is open to every student.",
      "Open Organizations, choose the organization, and press \"Join\". You can also ask for an officer position there. The organization's President approves your request. Councils and college clubs accept only students of their college."
    ],
  "join-wait":
    "There is no fixed waiting time: the organization's President (or Governor) decides. You get a notification as soon as they accept or decline. Until then the organization shows \"Pending\" in My organizations.",
  "join-many":
    "Yes. You may be a member of the SSC, your college council and any clubs of your college at the same time. Each organization approves its own members.",
  "join-officer":
    "Yes. When you join (or when you register) you may ask for an officer position. The President decides which position you get, if any. Officers are also chosen in the yearly election.",
  "join-declined":
    "Ask the organization's officers why, for example through its page or the council's concerns form. If your college or program was wrong, fix it in Settings first, then ask to join again.",
  "register":
    [
      "Press \"Register\" at the top of the page (or \"Continue with Google\").\nUse your @my.cspc.edu.ph school e-mail and your student number.\nChoose your college, program, year and section.\nYour request to join your college council is sent for you (you may ask for an officer position), then finish and log in.",
      "Press \"Register\" at the top of the page.\nUse your @my.cspc.edu.ph school e-mail and your student number.\nChoose your college, program, year and section.\nOptionally ask to join an organization, then finish and log in."
    ]
};

// Replaces the outdated answers above with the current ones. Returns how many were changed.
async function refreshOutdated(conn) {
  let changed = 0;
  for (const [key, old] of Object.entries(OUTDATED)) {
    const entry = ENTRIES.find((e) => e[0] === key);
    const [result] = await conn.query('UPDATE dagi_faqs SET answer = ? WHERE question = ? AND answer IN (?)', [entry[3], entry[2], [].concat(old)]);
    changed += result.affectedRows;
  }
  return changed;
}

// Inserts every entry whose question is not in dagi_faqs yet, then links follow-ups to their parent.
// conn: a mysql2 connection or pool. userId: who is recorded as the author (SASO staff). Returns how many were added.
async function addMissing(conn, userId) {
  const [rows] = await conn.query('SELECT id, question FROM dagi_faqs');
  const idOf = new Map(rows.map((r) => [r.question, r.id]));
  const byKey = new Map(ENTRIES.map((e) => [e[0], e]));
  let added = 0;
  for (const [, kind, question, answer, keywords, link] of ENTRIES) {
    if (idOf.has(question)) continue;
    const [result] = await conn.query(
      'INSERT INTO dagi_faqs (kind, question, answer, keywords, link, updated_by) VALUES (?, ?, ?, ?, ?, ?)',
      [kind, question, answer, keywords, link, userId]
    );
    idOf.set(question, result.insertId);
    added += 1;
  }
  // A follow-up is linked only when it has no parent yet (SASO may have moved it on purpose)
  for (const [, , question, , , , parentKey] of ENTRIES) {
    if (!parentKey) continue;
    const parentId = idOf.get(byKey.get(parentKey)[2]);
    await conn.query('UPDATE dagi_faqs SET parent_id = ? WHERE id = ? AND parent_id IS NULL', [parentId, idOf.get(question)]);
  }
  return added;
}

module.exports = { ENTRIES, OUTDATED, addMissing, refreshOutdated };

// node database/dagi-faq.js  -> adds the missing entries to the database in .env and updates outdated answers (C124)
if (require.main === module) {
  require('dotenv').config({ quiet: true });
  const pool = require('../db');
  (async () => {
    const [[staff]] = await pool.query("SELECT id FROM users WHERE role IN ('saso_admin', 'saso_moderator') ORDER BY role = 'saso_admin' DESC, id LIMIT 1");
    const added = await addMissing(pool, staff ? staff.id : null);
    console.log(`DAGI FAQ: ${added} new entr${added === 1 ? 'y' : 'ies'} added; follow-ups linked.`);
    const changed = await refreshOutdated(pool);
    console.log(`DAGI FAQ: ${changed} outdated answer(s) updated (C124).`);
    await pool.end();
  })().catch((err) => {
    console.error('Could not update the DAGI FAQ:', err.message);
    process.exit(1);
  });
}
