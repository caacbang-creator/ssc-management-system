// Resets the database and fills it with FAKE demo data.
// Usage: npm run db:reset   (WARNING: deletes all existing data)
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');   // built into Node (not a package): random office code
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const { STRICT_MODE, sslOptions } = require('../db');

// Returns a 'YYYY-MM-DD' date string, offset by a number of days from today
function dayFromToday(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

// Like dayFromToday, but a Saturday or Sunday moves to the next Monday, so a demo event at a
// campus venue always falls on a day the venue is open (C64)
function weekdayFromToday(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  if (d.getDay() === 6) d.setDate(d.getDate() + 2);
  if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// C65: the private folder of accreditation files (the tests use their own, UPLOADS_PRIVATE_DIR)
const ACCREDITATION_DIR = path.join(__dirname, '..', process.env.UPLOADS_PRIVATE_DIR || 'uploads-private', 'accreditation');

// Writes a one-page FAKE PDF ("Sample document - fake data") into ACCREDITATION_DIR and returns its
// server-chosen file name. Demo data only; never a real organization's document.
function samplePdf(title, folder = null) {
  const dir = folder ? path.join(path.dirname(ACCREDITATION_DIR), folder) : ACCREDITATION_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const text = `Sample document - fake data: ${title}`.replace(/[()\\]/g, '');
  const stream = `BT /F1 14 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => { pdf += `${String(o).padStart(10, '0')} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.pdf`;
  fs.writeFileSync(path.join(dir, name), pdf);
  return name;
}

async function main() {
  const seedPassword = process.env.SEED_PASSWORD;
  if (!seedPassword) {
    console.error('SEED_PASSWORD is missing in .env. Add it and run again.');
    process.exit(1);
  }

  // The database to (re)build: ssc_db for the demo, ssc_test for the automated tests (C38).
  // The name goes into the SQL text, so only letters, digits and _ are accepted.
  const dbName = process.env.DB_NAME || 'ssc_db';
  if (!/^[A-Za-z0-9_]{1,64}$/.test(dbName)) {
    console.error('DB_NAME may only contain letters, digits and _.');
    process.exit(1);
  }

  // multipleStatements is needed to run the whole schema file at once.
  // It is used ONLY here, on our own file - never in the app or with user input.
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: sslOptions(), // TLS for the hosted database (see db.js)
    multipleStatements: true
  });

  try {
    await conn.query(`SET SESSION sql_mode = '${STRICT_MODE}'`);
    // schema.sql says "ssc_db" (so it can also be imported in phpMyAdmin); use DB_NAME instead
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8').split('ssc_db').join(dbName);
    await conn.query(schema);
    console.log('Schema created.');

    // Every demo account gets the same password, hashed with bcrypt cost 12
    const hash = await bcrypt.hash(seedPassword, 12);

    // ---------- users ----------
    // Officers: the real SY 2026-2027 SSC officers with their school e-mails (decision C15).
    // Their student numbers are placeholders. Everyone except SASO and the superadmin has the
    // system role 'student'; officer positions are given per organization in org_members below.
    // Students: fake demo accounts.
    const users = [
      // key, student_no, first, last, email, system role
      ['president', '2023-10001', 'Jester Carl SJ.', 'Sumpay', 'jodelatorre@my.cspc.edu.ph', 'student'],
      ['vpInternal', '2023-10002', 'Ralph Joe Francis', 'Abonal', 'raabonal@my.cspc.edu.ph', 'student'],
      ['vpExternal', '2023-10003', 'Jessil', 'Martinez', 'jemartinez@my.cspc.edu.ph', 'student'],
      ['secretary', '2024-10004', 'Ma. Lourdes', 'Tulabot', 'matulabot@my.cspc.edu.ph', 'student'],
      ['treasurer', '2024-10005', 'Rj Patrick', 'Sernal', 'rjsernal@my.cspc.edu.ph', 'student'],
      ['auditor', '2024-10006', 'Krystine', 'Gospe', 'krgospe@my.cspc.edu.ph', 'student'],
      // The PIO holds the pro role (announcements and events)
      ['pro', '2024-10007', 'Camille', 'Salvadora', 'casalvadora@my.cspc.edu.ph', 'student'],
      ['custodian', '2024-10008', 'Luke', 'Ronquillo', 'luronquillo@my.cspc.edu.ph', 'student'],
      ['paolo', '2025-10009', 'Paolo', 'Reyes', 'paolo.reyes@my.cspc.edu.ph', 'student'],
      ['aisha', '2025-10010', 'Aisha', 'Mamalinta', 'aisha.mamalinta@my.cspc.edu.ph', 'student'],
      ['liza', '2025-10011', 'Liza', 'Ramos', 'liza.ramos@my.cspc.edu.ph', 'student'],
      ['joshua', '2026-10012', 'Joshua', 'Tan', 'joshua.tan@my.cspc.edu.ph', 'student'],
      ['mika', '2025-10013', 'Mika', 'Dela Peña', 'mika.delapena@my.cspc.edu.ph', 'student'],
      ['rafael', '2024-10014', 'Rafael', 'Odicta', 'rafael.odicta@my.cspc.edu.ph', 'student'],
      // C93a: the demo election's COMELEC (fake CCS students)
      ['jasmine', '2025-10015', 'Jasmine', 'Obias', 'jasmine.obias@my.cspc.edu.ph', 'student'],
      ['carlo', '2024-10016', 'Carlo', 'Mendoza', 'carlo.mendoza@my.cspc.edu.ph', 'student'],
      ['trisha', '2026-10017', 'Trisha', 'Velasco', 'trisha.velasco@my.cspc.edu.ph', 'student'],
      // SASO and the system administrator (C32): FAKE demo accounts, no student number.
      // The superadmin is created ONLY here; no form in the app can create one.
      ['superadmin', null, 'Arnel', 'Bautista', 'superadmin.demo@cspc.edu.ph', 'superadmin'],
      ['sasoAdmin', null, 'Carl Anthony', 'Acbang', 'caacbang@my.cspc.edu.ph', 'saso_admin'],
      ['sasoModerator', null, 'Nor-Ain', 'Pangandaman', 'saso.staff.demo@cspc.edu.ph', 'saso_moderator']
    ];
    // C75: department, program, year level and section of the demo students (fake values)
    const academic = {
      president: ['CCS', 'BSIT', 4, '4A'], vpInternal: ['CEA', 'BSCE', 4, '4B'], vpExternal: ['CAS', 'BSMath', 4, '4A'],
      secretary: ['CTDE', 'BPEd', 3, '3A'], treasurer: ['CTHBM', 'BSBA-FM', 3, '3B'], auditor: ['CHS', 'BSN', 3, '3A'],
      pro: ['CTHBM', 'BSTM', 3, '3A'], custodian: ['CEA', 'BSME', 3, '3C'], paolo: ['CCS', 'BSCS', 2, '2A'],
      aisha: ['CCS', 'BSIS', 2, '2B'], liza: ['CAS', 'ABEL', 2, '2A'], joshua: ['CTDE', 'BTVTEd', 1, '1A'],
      mika: ['CCS', 'BSIT', 2, '2A'], rafael: ['CCS', 'BSIS', 3, '3A'],
      jasmine: ['CCS', 'BSIT', 3, '3B'], carlo: ['CCS', 'BSCS', 4, '4A'], trisha: ['CCS', 'BLIS', 1, '1A']
    };
    // C92a: the two demo accounts whose mailboxes the team can open
    const TWO_STEP_EMAILS = ['caacbang@my.cspc.edu.ph', 'jodelatorre@my.cspc.edu.ph'];
    const ids = {};
    for (const [key, studentNo, first, last, email, role] of users) {
      const [college, program, yearLevel, section] = academic[key] || [null, null, null, null];
      const [result] = await conn.query(
        // C92: the demo accounts count as having confirmed their e-mail. C92a: only the accounts with team
        // members' real e-mails need the e-mailed code; the others sign in with the password only (demo).
        `INSERT INTO users (student_no, first_name, last_name, email, password_hash, role, college, program, year_level, section,
                            email_verified_at, two_factor)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)`,
        [studentNo, first, last, email, hash, role, college, program, yearLevel, section, TWO_STEP_EMAILS.includes(email) ? 1 : 0]
      );
      ids[key] = result.insertId;
    }
    const { president, vpInternal, pro, treasurer, secretary, custodian, paolo, aisha, liza } = ids;

    // ---------- organizations (C28) ----------
    // The SSC MUST be inserted first: it is id 1 (SSC_ORG_ID in models/organizationModel.js),
    // which runs the SSC-only campus services (C29). Then the college and campus student councils
    // overseen by SASO. Advisers are left empty: the real ones are entered by SASO, not invented here.
    const council = (college) => `The student council of the ${college} of Camarines Sur Polytechnic Colleges.`;
    const organizations = [
      ['Supreme Student Council', 'SSC', 'student_government', 'active',
        'The highest student governing body of Camarines Sur Polytechnic Colleges.', null, null],
      ['College of Engineering and Architecture Student Council', 'CEA-SC', 'student_government', 'active',
        council('College of Engineering and Architecture'), null, null],
      ['College of Arts and Sciences Student Council', 'CAS-SC', 'student_government', 'active',
        council('College of Arts and Sciences'), null, null],
      // C71: CCS-CSC and CTHBM-CSC descriptions come from their 2026 Constitutions and By-Laws
      ['College of Computer Studies - College Student Council', 'CCS-CSC', 'student_government', 'active',
        'The highest student government organization of the College of Computer Studies, representing every ' +
          'BSIT, BSCS, BLIS and BSIS student of Camarines Sur Polytechnic Colleges.', null, null],
      ['College of Health Sciences Student Council', 'CHS-SC', 'student_government', 'active',
        council('College of Health Sciences'), null, null],
      ['College of Tourism, Hospitality, and Business Management - College Student Council', 'CTHBM-CSC', 'student_government', 'active',
        'The official voice of the students of the College of Tourism, Hospitality, and Business Management, ' +
          'representing every BSHM, BSTM, BSEntrep, BSOA and BSBA-FM student of Camarines Sur Polytechnic Colleges.',
        'Lalaine M. Lastrollo, Ph.D.', null],
      ['Buhi Campus Student Council', 'BUHI-SC', 'student_government', 'active',
        'The student council of the Buhi Campus of Camarines Sur Polytechnic Colleges.', null, null],
      ['College of Technological and Developmental Education Student Council', 'CTDE-SC', 'student_government', 'active',
        council('College of Technological and Developmental Education'), null, null]
    ];
    const orgIds = {};
    for (const [name, acronym, category, status, description, adviser, adviserEmail] of organizations) {
      const [result] = await conn.query(
        `INSERT INTO organizations (name, acronym, category, status, description, adviser_name, adviser_email)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [name, acronym, category, status, description, adviser, adviserEmail]
      );
      orgIds[acronym] = result.insertId;
    }
    if (orgIds.SSC !== 1) throw new Error('The SSC must be organization id 1 (SSC_ORG_ID).');
    // C75: each college council takes only its own college's students; the SSC and Buhi stay open
    const councilColleges = { 'CEA-SC': 'CEA', 'CAS-SC': 'CAS', 'CCS-CSC': 'CCS', 'CHS-SC': 'CHS', 'CTHBM-CSC': 'CTHBM', 'CTDE-SC': 'CTDE' };
    for (const [acronym, college] of Object.entries(councilColleges)) {
      await conn.query('UPDATE organizations SET college = ? WHERE id = ?', [college, orgIds[acronym]]);
    }
    const SSC = orgIds.SSC;

    // ---------- organization members, SY 2026-2027 (C28, FR-TRM-01) ----------
    // org_members is the ONLY place positions are stored (C28). Liza's pending SSC membership
    // replaces the Round 1 "officer request".
    const schoolYear = '2026-2027';
    const members = [
      // org, user key, position, status
      ['SSC', 'president', 'president', 'active'],
      ['SSC', 'vpInternal', 'vp_internal', 'active'],
      ['SSC', 'vpExternal', 'member', 'active'],     // VP External and Auditor have no system position
      ['SSC', 'secretary', 'secretary', 'active'],
      ['SSC', 'treasurer', 'treasurer', 'active'],
      ['SSC', 'auditor', 'member', 'active'],
      ['SSC', 'pro', 'pro', 'active'],
      ['SSC', 'custodian', 'property_custodian', 'active'],
      ['SSC', 'paolo', 'member', 'active'],
      ['SSC', 'liza', 'member', 'pending'],
      // The people below are FAKE demo accounts, not the councils' real officers
      ['CCS-CSC', 'mika', 'president', 'active'],
      ['CCS-CSC', 'rafael', 'treasurer', 'active'],
      ['CCS-CSC', 'paolo', 'member', 'active'],       // one student, two organizations
      ['CCS-CSC', 'aisha', 'member', 'pending'],
      ['CCS-CSC', 'jasmine', 'member', 'active'],
      ['CCS-CSC', 'carlo', 'member', 'active'],
      ['CCS-CSC', 'trisha', 'member', 'active'],
      ['CTDE-SC', 'joshua', 'president', 'active']
    ];
    for (const [org, userKey, position, status] of members) {
      await conn.query(
        `INSERT INTO org_members (org_id, user_id, school_year, position, status, decided_by, decided_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [orgIds[org], ids[userKey], schoolYear, position, status,
          status === 'active' ? ids.sasoAdmin : null, status === 'active' ? dayFromToday(-90) : null]
      );
    }
    // C93e: every active member of a student council (college councils and Buhi) is also an SSC member
    await conn.query(
      `INSERT IGNORE INTO org_members (org_id, user_id, school_year, position, status, decided_by, decided_at)
       SELECT ?, m.user_id, m.school_year, 'member', 'active', ?, ?
       FROM org_members m JOIN organizations o ON o.id = m.org_id
       WHERE o.category = 'student_government' AND o.id <> ? AND m.status = 'active'`,
      [SSC, ids.sasoAdmin, dayFromToday(-90), SSC]
    );

    // ---------- C93: a demo officer election (CCS-CSC, officers for next school year) ----------
    // C93d: created by the SASO head and handed to the council a week ago. Published, and voting runs from today for five days, so the demo can vote at once. Candidates and
    // the COMELEC (named by the SASO head, C93a) are active CCS-CSC members (fake accounts). No votes are seeded.
    const [ccsElection] = await conn.query(
      `INSERT INTO elections (org_id, school_year, term_year, voting_starts, voting_ends, status, created_by, handed_over_at)
       VALUES (?, ?, '2027-2028', ?, ?, 'open', ?, ?)`,
      [orgIds['CCS-CSC'], schoolYear, dayFromToday(0), dayFromToday(5), ids.sasoAdmin, dayFromToday(-7)]
    );
    for (const [userKey, position, platform] of [
      ['rafael', 'president', 'Open finances: every peso the council spends posted each month.'],
      ['paolo', 'president', 'More hands-on workshops and a peer tutoring hour every week.'],
      ['mika', 'vp_internal', 'Faster replies to concerns and one General Assembly every quarter.']
    ]) {
      await conn.query('INSERT INTO election_candidates (election_id, user_id, position, platform) VALUES (?, ?, ?, ?)',
        [ccsElection.insertId, ids[userKey], position, platform]);
    }
    for (const userKey of ['jasmine', 'carlo', 'trisha']) {
      await conn.query('INSERT INTO election_comelec (election_id, user_id, appointed_by) VALUES (?, ?, ?)',
        [ccsElection.insertId, ids[userKey], ids.sasoAdmin]);
    }

    // ---------- campus venues (FR-ACT-02) ----------
    // C64: the three CSPC venues, each with its own hours and days (starting values; the SASO head edits them)
    for (const [venue, open, close, days] of [
      ['CSPC Gymnasium', '07:00', '21:00', 'mon,tue,wed,thu,fri,sat'],
      ['CSPC Auditorium', '08:00', '17:00', 'mon,tue,wed,thu,fri'],
      ['CSPC Amphitheater', '07:00', '18:00', 'mon,tue,wed,thu,fri,sat']
    ]) {
      await conn.query('INSERT INTO venues (name, open_time, close_time, open_days) VALUES (?, ?, ?, ?)',
        [venue, open, close, days]);
    }

    // ---------- About SSC (the single row) ----------
    await conn.query(
      'INSERT INTO org_about (org_id, overview, mission, vision, goals, updated_by) VALUES (?, ?, ?, ?, ?, ?)',
      [
        SSC,
        'The Supreme Student Council (SSC) is the highest student governing body of Camarines Sur ' +
          'Polytechnic Colleges. It represents all students and works with the administration on ' +
          'student welfare, activities and services.',
        // Mission, vision and goals: the SSC's official text
        'To establish a student-led organization that actively engage, supports, and advocates for ' +
          'student voices while promoting a sense of community, leadership, and personal development ' +
          'among students.',
        'To empower, represent, and advocate for the rights and interests of the student body, ' +
          'thereby fostering a positive and inclusive school environment.',
        [
          'Support Institutionally Recognized and Accredited Student Organizations whose goals do not ' +
            'violate the law, public order, or educational Institutional policy and foster student ' +
            'leadership and sense of responsibility among student leaders;',
          'Develop moral character and personal discipline among the students for the welfare of this ' +
            'educational Institution;',
          'Establish and sustain avenues for students to express feedback on school policy, events, and ' +
            'issues; and',
          'Organize inclusive events and activities that reflect the student body’s different interests ' +
            'and backgrounds.'
        ].join('\n'),
        president
      ]
    );

    // ---------- committees and officer directory ----------
    const committees = [
      ['Academic Affairs', 'Tutorials, academic concerns and student-faculty dialogue.'],
      ['Student Welfare', 'Wellness programs, student services and assistance.'],
      ['Finance', 'Budget planning and financial transparency.'],
      ['Public Information', 'Announcements, social media and campus news.'],
      ['Sports and Culture', 'Intramurals, arts and cultural events.']
    ];
    const committeeIds = [];
    for (const [name, description] of committees) {
      const [result] = await conn.query(
        'INSERT INTO committees (org_id, name, description) VALUES (?, ?, ?)',
        [SSC, name, description]
      );
      committeeIds.push(result.insertId);
    }

    const term = '2026-2027';
    // Official SSC portraits, resized for the web, in public/img/officers/ (decision C16)
    // The last column links each directory entry to its login (C25), so office pages can show the photo
    const officers = [
      ['Jester Carl SJ. Sumpay', 'President', null, 'president.jpg', 1, ids.president],
      ['Ralph Joe Francis Abonal', 'Vice President for Internal Affairs', committeeIds[0], 'vp-internal.jpg', 2, ids.vpInternal],
      ['Jessil Martinez', 'Vice President for External Affairs', null, 'vp-external.jpg', 3, ids.vpExternal],
      ['Ma. Lourdes Tulabot', 'Secretary', null, 'secretary.jpg', 4, ids.secretary],
      ['Rj Patrick Sernal', 'Treasurer', committeeIds[2], 'treasurer.jpg', 5, ids.treasurer],
      ['Krystine Gospe', 'Auditor', null, 'auditor.jpg', 6, ids.auditor],
      ['Camille Salvadora', 'Public Information Officer', committeeIds[3], 'pio.jpg', 7, ids.pro],
      ['Luke Ronquillo', 'Property Custodian', null, 'property-custodian.jpg', 8, ids.custodian]
    ];
    for (const [fullName, position, committeeId, photo, sortOrder, userId] of officers) {
      await conn.query(
        `INSERT INTO officers (org_id, full_name, position, committee_id, term, photo_path, sort_order, user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [SSC, fullName, position, committeeId, term, `/img/officers/${photo}`, sortOrder, userId]
      );
    }

    // ---------- C71: college councils from their 2026 Constitutions and By-Laws ----------
    // Mission, vision and goals are the councils' own text. Membership fee per semester: CCS-CSC
    // Article III Sec. 2 (PHP 75.00), CTHBM-CSC Article IV Sec. 2 (PHP 50.00).
    const councilAbout = [
      ['CCS-CSC', 75.00, {
        overview: 'The College of Computer Studies – College Student Council (CCS-CSC) is the highest student ' +
          'government organization of the bona fide students of the College of Computer Studies. It covers all ' +
          'programs and levels of the College: Bachelor of Science in Information Technology (BSIT), Computer ' +
          'Science (BSCS), Information Systems (BSIS), and Bachelor of Library and Information Science (BLIS). ' +
          'Its office is at the CSPC Main Campus.',
        mission: 'In the enjoyment of academic freedom, the CCS-CSC commits to create programs and activities, ' +
          'and take necessary action to attain growth of the College of Computer Studies’ studentry.',
        vision: 'The interest and welfare of the students of the College of Computer Studies shall be the primary ' +
          'concern of the CCS-CSC, and with due objectives, fairness and justice shall always be observed.',
        goals: [
          'To foster unity and camaraderie among the students of the College of Computer Studies;',
          'To promote good governance within the College of Computer Studies by upholding transparency and ' +
            'accountability through all the organization’s actions;',
          'To provide the students of the College of Computer Studies with seminars, workshops, and other ' +
            'activities that promote digital literacy among other organizations and schools in the Philippines;',
          'To address matters affecting the interests, welfare, and affairs of the students of the College of ' +
            'Computer Studies in coordination with the college administration; and',
          'To pursue the continual development of its services in the best interest of the College of Computer ' +
            'Studies’ studentry.'
        ],
        history: 'The CCS-CSC is a democratic and autonomous organization: sovereignty resides in the students, ' +
          'and the student government emanates from them. Every College Student Council is under the Supreme ' +
          'Student Council, and coordinates with the Student Affairs and Services Office (SASO) on student matters.' +
          '\n\nIts Constitution and By-Laws was adopted in 2026.'
      }],
      ['CTHBM-CSC', 50.00, {
        overview: 'The College of Tourism, Hospitality, and Business Management – College Student Council ' +
          '(CTHBM-CSC) serves as the official voice of the student body of the College. It represents all bona fide ' +
          'students enrolled in Hospitality Management (BSHM), Tourism Management (BSTM), Entrepreneurship ' +
          '(BSEntrep), Office Administration (BSOA), and Business Administration major in Financial Management ' +
          '(BSBA-FM), and coordinates student activities with the associations under the College.',
        mission: 'The CTHBM – College Student Council is committed to representing and serving the interests, ' +
          'rights, and welfare of all students through responsible, inclusive, transparent, and accountable student ' +
          'governance. It seeks to provide responsive programs and services, strengthen student participation and ' +
          'representation, promote academic and personal development, foster collaboration among CTHBM programs ' +
          'and organizations, and create meaningful opportunities for students to lead, contribute, and serve.',
        vision: 'The CTHBM - College Student Council envisions a united, empowered, and progressive student ' +
          'community where every student is heard, represented, and given meaningful opportunities to learn, lead, ' +
          'participate, and serve. It aspires to foster a culture of integrity, inclusivity, excellence, ' +
          'accountability, and active student participation that contributes to the continuous growth and ' +
          'development of the College.',
        goals: [
          'Strengthened Student Representation and Governance: to ensure responsive, inclusive, and accountable ' +
            'representation by providing accessible channels for student consultation, participation, and decision-making.',
          'Enhanced Student Welfare and Development: to promote programs and services that support the academic, ' +
            'personal, social, and professional development of CTHBM students.',
          'Active Student Leadership and Participation: to develop responsible student leaders and encourage ' +
            'active participation in college activities, organizations, and initiatives.',
          'Stronger CTHBM Collaboration and Unity: to foster cooperation among students, programs, organizations, ' +
            'faculty, and administration in advancing shared interests and strengthening the College community.',
          'Transparent and Sustainable Student Service: to uphold integrity, transparency, accountability, and ' +
            'responsible resource management while implementing relevant and sustainable programs responsive to student needs.'
        ],
        history: 'The CTHBM-CSC Constitution and By-Laws was revised on 21 August 2026 at Camarines Sur Polytechnic ' +
          'Colleges, Nabua, Camarines Sur.\n\nThe revision adds a Legislative Secretary, two Program Representatives ' +
          'per academic program forming the Legislative Council, and an Assistant Auditor, all beginning Academic ' +
          'Year 2027–2028.'
      }]
    ];
    for (const [acronym, dues, about] of councilAbout) {
      // The council's logo, taken from the cover of its Constitution and By-Laws
      await conn.query('UPDATE organizations SET semester_dues = ?, logo_path = ? WHERE id = ?',
        [dues, `/img/orgs/${acronym.toLowerCase()}.png`, orgIds[acronym]]);
      await conn.query(
        'INSERT INTO org_about (org_id, overview, mission, vision, goals, history, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [orgIds[acronym], about.overview, about.mission, about.vision, about.goals.join('\n'), about.history, president]
      );
    }

    // CTHBM-CSC officers SY 2026-2027, as signed in its Constitution and By-Laws (21 August 2026).
    // Real names, published by the council itself; directory entries only, no login accounts (C71).
    const cthbmOfficers = [
      ['Kurt Q. Olleres', 'Governor'],
      ['Romel N. Bitara', 'Vice Governor for Internal Affairs'],
      ['Ken Jonathan L. Felices', 'Vice Governor for External Affairs'],
      ['Monica O. Abing', 'Executive Secretary'],
      ['Ilonah Kyle S. Tan', 'Secretary General'],
      ['Exequiel S. Paraguison', 'Executive Financial Officer'],
      ['Necole Ashley L. Tuppil', 'Assistant Financial Officer'],
      ['Joana Mae R. Herrera', 'Auditor'],
      ['Julius Clyde A. Follosco', 'Business Manager 1'],
      ['Joshua Earl A. Sazon', 'Business Manager 2'],
      ['Sofia M. Ramos', 'Public Relations Officer'],
      ['Ma. Luisa D. Galvez', 'Deputy Ethical Standards Officer'],
      ['Michael D. Orbita Jr.', 'Sports Coordinator'],
      ['Ma. Fatima A. Villadares', 'Assistant Coordinator'],
      ['Shon Marion M. Padua', 'External Linkages Coordinator'],
      ['Dekembe A. Cornelio', 'Cultural Coordinator'],
      ['Kurt Daniel H. Nueca', 'Special Needs Coordinator'],
      ['Karl Joseph C. Matubis', 'Gender and Development Coordinator'],
      ['Julius C. Aballa', 'Human Rights Coordinator'],
      ['Ma. Kyla Rhiz Aguila', 'Multimedia Coordinator 1'],
      ['Leah P. Armillos', 'Multimedia Coordinator 2'],
      ['Irish Alexis D. Aychoco', 'Technical Coordinator'],
      ['Mary France G. Mimay', 'Ways and Means Coordinator'],
      ['James Allen B. Lopez', 'Photographer'],
      ['Juriel Marie B. Bataller', 'BS-ENTREP Board Member'],
      ['Jake B. Fuensalida', 'BSHM Board Member'],
      ['Myra Mae T. Vargas', 'BSOA Board Member'],
      ['Hanna Nicole A. Dondonilla', 'BSBA-FM Board Member'],
      ['Cesna Althea H. Sorne', 'BSTM Board Member'],
      ['Mari Justine A. Papares', 'Student Adviser']
    ];
    for (const [i, [fullName, position]] of cthbmOfficers.entries()) {
      await conn.query(
        `INSERT INTO officers (org_id, full_name, position, committee_id, term, photo_path, sort_order, user_id)
         VALUES (?, ?, ?, NULL, ?, NULL, ?, NULL)`,
        [orgIds['CTHBM-CSC'], fullName, position, term, i + 1]
      );
    }

    // ---------- announcements (one per status) ----------
    await conn.query(
      `INSERT INTO announcements (org_id, title, category, body, news_date, status, created_by, reviewed_by, published_at)
       VALUES (?, ?, ?, ?, ?, 'published', ?, ?, ?)`,
      [SSC, 'Enrollment advisory for the second semester', 'academic',
        'Enrollment for the second semester opens next month. Please settle your clearance early.',
        dayFromToday(-100), pro, vpInternal, dayFromToday(-100)]
    );

    // ---------- published news with posters ----------
    // The posters are in public/newsimg/<folder>/ (official SSC pubmats, see docs/decisions.md).
    // Listed oldest first; the newest one becomes the featured post on the News page.
    // Bodies are placeholders for the team to fill in.
    const newsPosts = [
      ['Call for SSC Assistants and Committee Directors', 'opportunity', dayFromToday(-95), '/newsimg/search',
        ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eigth', 'nineth']
          .map((name) => `${name}.jpg`)],
      ['Orientation Seminar', 'general', dayFromToday(-80), '/newsimg/2Orsem',
        ['757523965_1027779183439318_1344236409131355570_n.jpg']],
      ['Happy birthday, Gab!', 'general', dayFromToday(-75), '/newsimg/3Gabbday', ['1.jpg']],
      ['Orgbit 2026: The CSPC Organizational Fair', 'general', dayFromToday(-70), '/newsimg/4Orgbit', ['1.jpg']],
      ['Saurbetes', 'general', dayFromToday(-50), '/newsimg/5Saurbetes', ['1.jpg']],
      ['Meet your host', 'general', dayFromToday(-40), '/newsimg/6Meetyourhost', ['1.jpg']],
      ['Happy birthday, Earl!', 'general', dayFromToday(-20), '/newsimg/7EarlBday', ['1.jpg']]
    ];
    for (const [title, category, date, folder, files] of newsPosts) {
      const [post] = await conn.query(
        `INSERT INTO announcements (org_id, title, category, body, news_date, status, created_by, reviewed_by, published_at)
         VALUES (?, ?, ?, ?, ?, 'published', ?, ?, ?)`,
        [SSC, title, category, 'Details to follow.', date, pro, vpInternal, date]
      );
      for (let i = 0; i < files.length; i++) {
        await conn.query(
          'INSERT INTO announcement_photos (announcement_id, file_path, sort_order) VALUES (?, ?, ?)',
          [post.insertId, `${folder}/${files[i]}`, i + 1]
        );
      }
    }
    // A members-only post (C55): only active SSC members, its officers and SASO can read it
    await conn.query(
      `INSERT INTO announcements (org_id, title, category, audience, body, news_date, status, created_by, reviewed_by, published_at)
       VALUES (?, ?, 'general', 'members', ?, ?, 'published', ?, ?, NOW())`,
      [SSC, 'Members meeting: officer reports', 'Fake demo text. All SSC members: the officers report on the first semester.',
        dayFromToday(-60), pro, vpInternal]
    );
    await conn.query(
      `INSERT INTO announcements (org_id, title, category, body, news_date, status, created_by)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
      [SSC, 'Call for student volunteers', 'opportunity',
        'The SSC is looking for volunteers for the upcoming foundation week.', dayFromToday(-2), pro]
    );
    await conn.query(
      `INSERT INTO announcements (org_id, title, category, body, news_date, status, created_by)
       VALUES (?, ?, ?, ?, ?, 'draft', ?)`,
      [SSC, 'Library hours update', 'advisory', 'Draft: confirm the new library hours with the admin office.',
        dayFromToday(0), pro]
    );

    // ---------- events ----------
    const [openEvent] = await conn.query(
      `INSERT INTO events (org_id, title, description, venue, event_date, start_time, end_time, capacity,
         status, created_by, reviewed_by, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, NOW())`,
      [SSC, 'Leadership Training Seminar', 'A half-day seminar on student leadership and teamwork.',
        'CSPC Gymnasium', weekdayFromToday(14), '08:00', '12:00', 100, pro, vpInternal]
    );
    await conn.query(
      `INSERT INTO events (org_id, title, description, venue, event_date, start_time, capacity, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [SSC, 'Campus Clean-up Drive', 'Help keep our campus clean and green.',
        'Main Quadrangle', dayFromToday(21), '07:00', 50, pro]
    );
    await conn.query(
      `INSERT INTO events (org_id, title, description, venue, event_date, start_time, end_time, capacity,
         documentation, status, created_by, reviewed_by, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)`,
      [SSC, 'Freshmen Welcome Assembly', 'Orientation and welcome program for first-year students.',
        'CSPC Auditorium', dayFromToday(-30), '13:00', '17:00', 300,
        'About 250 first-year students attended. Officers introduced SSC services.',
        pro, vpInternal, dayFromToday(-45)]
    );

    // ---------- completed events with photos ----------
    // The image files are in public/img/<folder>/ (official SSC photos, see docs/decisions.md).
    // Each file list is in chronological order; its position becomes sort_order.
    // Descriptions, venues and times are placeholders for the team to fill in.
    const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
    const photoEvents = [
      ['Oath of Office', dayFromToday(-120), '/img/1Oathofoffice',
        ORDINALS.slice(0, 6).map((name) => `${name}.jpg`)],
      ['Search for SSC Assistants and Committee Directors', dayFromToday(-88), '/img/2SearchforAssandCom',
        ORDINALS.slice(0, 7).map((name) => `${name}.jpg`)],
      ['1st General Meeting', dayFromToday(-60), '/img/31stGeneralMeeting',
        Array.from({ length: 10 }, (_, i) => `${i + 1}.jpg`)]
    ];
    for (const [title, date, folder, files] of photoEvents) {
      const [photoEvent] = await conn.query(
        `INSERT INTO events (org_id, title, description, venue, event_date, start_time, capacity,
           documentation, status, created_by, reviewed_by, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)`,
        [SSC, title, 'Details to follow.', 'CSPC Campus', date, '08:00', 100,
          'Details to follow.', pro, vpInternal, date]
      );
      for (let i = 0; i < files.length; i++) {
        await conn.query(
          'INSERT INTO event_photos (event_id, file_path, sort_order) VALUES (?, ?, ?)',
          [photoEvent.insertId, `${folder}/${files[i]}`, i + 1]
        );
      }
    }

    await conn.query(
      'INSERT INTO event_registrations (event_id, user_id) VALUES (?, ?)',
      [openEvent.insertId, paolo]
    );

    // ---------- concerns (one named, one anonymous) ----------
    const year = new Date().getFullYear();
    await conn.query(
      `INSERT INTO concerns (reference_no, user_id, category, subject, message, status)
       VALUES (?, ?, ?, ?, ?, 'submitted')`,
      [`C-${year}-0001`, paolo, 'facilities', 'Broken ceiling fan in Room 204',
        'The ceiling fan in Room 204 has not worked for two weeks.']
    );
    await conn.query(
      `INSERT INTO concerns (reference_no, user_id, category, subject, message, status,
         response, responded_by, responded_at)
       VALUES (?, NULL, ?, ?, ?, 'responded', ?, ?, NOW())`,
      [`C-${year}-0002`, 'student_services', 'Long queue at the registrar',
        'The registrar queue takes more than two hours during enrollment.',
        'We raised this with the registrar. An online queue will be tried next semester.', vpInternal]
    );

    // ---------- items and transactions ----------
    const items = [
      ['Extension cord', '10-meter heavy-duty extension cord', 5],
      ['Projector', 'Portable LCD projector with HDMI cable', 2],
      ['Folding chair', 'Monobloc folding chair', 40],
      ['Sound system', 'Speaker with two wireless microphones', 1]
    ];
    const itemIds = [];
    for (const [name, description, quantity] of items) {
      const [result] = await conn.query(
        'INSERT INTO items (name, description, quantity) VALUES (?, ?, ?)',
        [name, description, quantity]
      );
      itemIds.push(result.insertId);
    }
    // C111: a student council lends its own items to its own members (fake sample items)
    for (const [name, description, quantity] of [
      ['Projector', 'CCS-CSC projector for class presentations', 1],
      ['Extension cord', '5-meter extension cord', 3]
    ]) {
      await conn.query('INSERT INTO items (org_id, name, description, quantity) VALUES (?, ?, ?, ?)',
        [orgIds['CCS-CSC'], name, description, quantity]);
    }

    await conn.query(
      `INSERT INTO transactions (reference_no, user_id, type, purpose, preferred_date, preferred_time, status)
       VALUES (?, ?, 'clearance_appointment', ?, ?, ?, 'pending')`,
      [`T-${year}-0001`, aisha, 'Sign SSC clearance for the semester', dayFromToday(5), '10:00']
    );
    await conn.query(
      `INSERT INTO transactions (reference_no, user_id, type, purpose, preferred_date, item_id, quantity,
         return_date, status, remarks, reviewed_by)
       VALUES (?, ?, 'item_borrowing', ?, ?, ?, ?, ?, 'approved', ?, ?)`,
      [`T-${year}-0002`, paolo, 'Class presentation', dayFromToday(3), itemIds[1], 1,
        dayFromToday(4), 'Please pick up at the SSC office.', vpInternal]
    );

    // ---------- borrowing log (C19): one returned loan and one walk-in that is overdue ----------
    // T-0002 above is approved but not handed over yet, so it waits on the custodian's desk.
    await conn.query(
      `INSERT INTO item_loans (item_id, borrower_id, quantity, released_at, released_by, due_date,
         returned_at, returned_by, return_condition, notes)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?, 'good', ?)`,
      [itemIds[1], aisha, `${dayFromToday(-12)} 09:00:00`, custodian, dayFromToday(-10),
        `${dayFromToday(-10)} 16:30:00`, custodian, 'Walk-in for a CCS seminar']
    );
    await conn.query(
      `INSERT INTO item_loans (item_id, borrower_id, quantity, released_at, released_by, due_date, notes)
       VALUES (?, ?, 2, ?, ?, ?, ?)`,
      [itemIds[0], liza, `${dayFromToday(-4)} 13:00:00`, custodian, dayFromToday(-1), 'Walk-in for a booth']
    );

    // ---------- annual budget and liquidation reports (decision C18) ----------
    // C69: an approved budget proposal; its total (1,000,000.00) is the sum of these FAKE lines
    await conn.query(
      `INSERT INTO annual_budgets (org_id, school_year, amount, status, submitted_by, submitted_at, decided_by, decided_at, updated_by)
       VALUES (?, ?, ?, 'approved', ?, ?, ?, ?, ?)`,
      [SSC, '2026-2027', 1000000.00, ids.president, dayFromToday(-120), ids.sasoAdmin, dayFromToday(-115), treasurer]
    );
    for (const [item, amount] of [
      ['Student activities and events', 400000], ['Campus services (concerns, requests, borrowing)', 250000],
      ['Office supplies and printing', 150000], ['Contingency', 200000]
    ]) {
      await conn.query('INSERT INTO budget_items (org_id, school_year, item, amount) VALUES (?, ?, ?, ?)', [SSC, '2026-2027', item, amount]);
    }

    // The SSC's liquidation reports, line by line. Totals are NOT stored: the app adds them up
    // (SaurBETes: expenses 6,446.00, sales 6,930.00, net income 484.00; ORSEM 2026: expenses 5,731.00).
    const liquidations = [
      {
        title: 'Liquidation Report: SSC SaurBETes',
        start: '2026-08-04', end: '2026-08-05',
        notes: 'Held on August 4 and 5, 2026.',
        // item, receipt no. (null = acknowledgement receipt), date, particulars, amount
        expenses: [
          ['Ice Cream', null, '2026-08-04', 'Acknowledgement Receipt', 3100.00],
          ['Ice Cream', null, '2026-08-05', 'Acknowledgement Receipt', 3100.00],
          ['Tissues', '0001283', '2026-08-04', 'C.G Baking\'s and Milktea Supplies Trading', 65.00],
          ['Tissues', '018105', '2026-08-05', 'LCC Supermarket', 58.00],
          ['Utensils', '0001286', '2026-08-04', 'C.G Baking\'s and Milktea Supplies Trading', 48.00],
          ['Utensils', '0001288', '2026-08-04', 'C.G Baking\'s and Milktea Supplies Trading', 75.00]
        ],
        // product, quantity sold, unit price
        sales: [
          ['Ice Cream (Cone)', 206, 15.00],
          ['Ice Cream (Cup)', 192, 20.00]
        ]
      },
      {
        title: 'Liquidation Report: ORSEM 2026',
        start: '2026-08-04', end: '2026-08-05',
        notes: 'Held on August 4 and 5, 2026. Receipts are dated from July 15 to August 5, 2026.',
        expenses: [
          ['Meals', '1168', '2026-07-15', 'Jollibee Nabua', 400.00],
          ['Meals', '001165', '2026-07-20', 'Drewvalle Frukt Skaka Fruit Shake', 80.00],
          ['Meals', '1179', '2026-07-20', 'Jollibee Nabua', 320.00],
          ['Meals', '1181', '2026-07-20', 'Jollibee Nabua', 320.00],
          ['Meals', '1197', '2026-07-24', 'Jollibee Nabua', 594.00],
          ['Meals', '018058', '2026-07-24', 'LCC Supermarket', 67.00],
          ['Meals', '0172', '2026-08-04', 'DMR Wet and Dry Goods Store', 72.00],
          ['Meals', '018085', '2026-08-04', 'LCC Supermarket', 671.00],
          ['Meals', '018086', '2026-08-04', 'LCC Supermarket', 378.00],
          ['Meals', '000488', '2026-08-04', 'Derecho Meat Stand', 600.00],
          ['Meals', '10313', '2026-08-04', 'Baino-Bergantin Sari-Sari Store', 321.00],
          ['Meals', '0438', '2026-08-04', 'A&J Water Refilling Station', 140.00],
          ['Meals', '0001284', '2026-08-04', 'C.G Baking\'s and Milktea Supplies Trading', 262.00],
          ['Meals', '000061', '2026-08-05', 'Dok-Tonton Grocery Products Trading', 60.00],
          ['Meals', '000486', '2026-08-05', 'Derecho Meat Stand', 600.00],
          ['Meals', '018103', '2026-08-05', 'LCC Supermarket', 461.75],
          ['Meals', '018104', '2026-08-05', 'LCC Supermarket', 189.00],
          ['Meals', '018106', '2026-08-05', 'LCC Supermarket', 19.25],
          ['Meals', '0174', '2026-08-05', 'DMR Wet and Dry Goods Store', 176.00]
        ],
        sales: []
      }
    ];
    for (const report of liquidations) {
      const [result] = await conn.query(
        `INSERT INTO financial_reports (org_id, title, school_year, period_start, period_end, notes,
           status, created_by, reviewed_by, published_at)
         VALUES (?, ?, '2026-2027', ?, ?, ?, 'published', ?, ?, '2026-08-12 10:00:00')`,
        [SSC, report.title, report.start, report.end, report.notes, treasurer, president]
      );
      for (const [item, receiptNo, date, particulars, amount] of report.expenses) {
        await conn.query(
          `INSERT INTO financial_report_expenses (report_id, item, receipt_no, receipt_date, particulars, amount)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [result.insertId, item, receiptNo, date, particulars, amount]
        );
      }
      for (const [product, quantity, unitPrice] of report.sales) {
        await conn.query(
          'INSERT INTO financial_report_sales (report_id, product, quantity, unit_price) VALUES (?, ?, ?, ?)',
          [result.insertId, product, quantity, unitPrice]
        );
      }
    }

    // ---------- resolutions: the SSC's official resolutions, s. 2025-2026 (decision C17) ----------
    // Pubmats in public/img/resolutions/, signed copies in public/files/resolutions/.
    // The text is the "RESOLVED" clause of each PDF, word for word (typos included, to match the signed copy).
    const resolutions = [
      ['001', '2025-07-02',
        'Resolution Approving the Conduct of Aqua-Ask InfoDesk: The 40th Commencement Exercises Facilitation ' +
          'and Disbursement of Fund Amounting to Nineteen Thousand Eight Hundred Sixty-Six Pesos (P19,866.00)',
        'RESOLVED, AS IT IS HEREBY RESOLVED, that the office authorizes the conduct of Aqua-Ask InfoDesk: ' +
          'The 40th Commencement Exercises Facilitation on July 7,9, and 10, 2025 and an amount of Nineteen ' +
          'Thousand Eight Hundred Sixty-Six (P19,866.00) shall be disbursed.'],
      ['002', '2025-07-02',
        'Resolution Approving the Appointment of Dr. Seth B. Barandon as One of the Organization’s Advisers ' +
          'for the Academic Year',
        'RESOLVED, AS IT IS HEREBY RESOLVED, that the organization confirms and approves the appointment of ' +
          'DR. SETH B. BARANDON to serve as one of the faculty advisers of the CSPC – Supreme Student Council, ' +
          'which functions include overseeing the organizational bureaucratic processes, ensure ethical ' +
          'practices of all officers, and shall aid and guide in all decisional affairs of the body;'],
      ['003', '2025-07-21',
        'Resolution Approving the Conduct of the Search for SSC Assistants and Committee Directors 2025 and ' +
          'Disbursement of Fund Amounting to Eight Thousand Thirty Pesos (Php 8,030.00)',
        'NOW, THEREFORE, BE IT RESOLVED, that the CSPC – Supreme Student Council approves the conduct of ' +
          'Search for SSC Assistants and Committee Directors 2025 that will span from July 22-29, 2025, and the ' +
          'disbursement of fund amounting to Eight Thousand Thirty Pesos (Php 8,030.00) to finance the event.'],
      ['004', '2025-07-21',
        'Resolution Approving the Conduct of the Supreme Student Council’s Facilitation and Contribution to ' +
          'CSPC’s Orientation Seminar 2025 and Disbursement of Fund Amounting to Twelve Thousand Six Hundred ' +
          'Fifty Pesos (Php 12,650.00)',
        'NOW, THEREFORE, BE IT RESOLVED, that the CSPC – Supreme Student Council approves its facilitation ' +
          'and contribution during the ORSEM 2025: Igniting the Flame of CSPCean Culture: Guiding New Journeys ' +
          'Toward Brilliance and Belonging at the CSPC Gymnasium on July 31 and August 1, 2025, d the ' +
          'disbursement of fund amounting to Twelve Thousand Six Hundred Pesos (Php 12,650.00) to finance ' +
          'the council’s needs for the event.'],
      ['005', '2025-07-21',
        'Resolution Approving the Conduct of ORGbit: ORSEM 2025 Booth Fair; SSC’s SaurBETes and Disbursement ' +
          'of Fund Amounting to Seven Thousand Seven Hundred Seventy-Seven (Php 7,777.00)',
        'NOW, THEREFORE, BE IT RESOLVED, that the CSPC – Supreme Student Council approves ORGbit: ORSEM 2025 ' +
          'Booth Fair; SSC’s SaurBETes, the disbursement of fund amounting to Seven Thousand Seven Hundred ' +
          'Seventy-Seven (Php 7,777.00), and shall oversee the registration, allocation, and adherence to ' +
          'guidelines for all participating recognized student organizations, ensuring the successful ' +
          'implementation of this initiative.']
    ];
    for (const [no, adopted, title, body] of resolutions) {
      await conn.query(
        `INSERT INTO resolutions (org_id, resolution_no, title, body, date_adopted, photo_path, pdf_path, status,
           created_by, reviewed_by, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)`,
        [SSC, `SSC-RES-2025-${no}`, title, body, adopted, `/img/resolutions/res-${no}.jpg`,
          `/files/resolutions/resolution-${no}-s2025-2026.pdf`, secretary, president, adopted]
      );
    }
    await conn.query(
      `INSERT INTO documents (org_id, title, doc_type, body, status, created_by)
       VALUES (?, ?, ?, ?, 'draft', ?)`,
      [SSC, 'Minutes of the first general assembly', 'minutes',
        'Draft minutes: attendance, agenda items and decisions.', secretary]
    );

    // ---------- office duty (C25): SAMPLE schedule, office code and attendance ----------
    // Demo data so the Office Now and Performance pages have something to show.
    // These logs are made up; they are not the officers' real attendance.
    // day_of_week uses MySQL DAYOFWEEK(): 1 = Sunday, 2 = Monday ... 7 = Saturday.
    const schedule = [
      // key, day_of_week, start time
      ['president', 2, '08:00'],
      ['vpInternal', 3, '08:00'],
      ['secretary', 4, '08:00'],
      ['treasurer', 4, '13:00'],     // two officers on Wednesday
      ['pro', 5, '08:00'],
      ['custodian', 6, '08:00']
    ];
    for (const [key, day, start] of schedule) {
      await conn.query(
        'INSERT INTO duty_schedule (user_id, day_of_week, start_time, created_at) VALUES (?, ?, ?, ?)',
        [ids[key], day, start, `${dayFromToday(-42)} 07:00:00`]   // on the schedule since the first sample week
      );
    }

    // Office code: 6 characters without look-alikes (no 0/O, no 1/I), using Node's built-in crypto
    const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let officeCode = '';
    for (let i = 0; i < 6; i++) officeCode += CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)];
    await conn.query('INSERT INTO office_code (id, code, updated_by) VALUES (1, ?, ?)', [officeCode, president]);

    // 'YYYY-MM-DD' + 'HH:MM' + minutes -> 'YYYY-MM-DD HH:MM:00'
    const at = (date, time, addMinutes) => {
      const [h, m] = time.split(':').map(Number);
      const total = h * 60 + m + addMinutes;
      return `${date} ${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}:00`;
    };
    // How many minutes after (or before) the start time each sample duty arrives.
    // More than 15 = late, so every 4th duty or so is late.
    const ARRIVALS = [-5, 2, 0, 22, 8, -10, 35, 4, 12, 18];
    let dutyCount = 0;
    for (let daysAgo = 42; daysAgo >= 1; daysAgo--) {   // the past six weeks, never today
      const date = dayFromToday(-daysAgo);
      const [y, mo, d] = date.split('-').map(Number);
      const dayOfWeek = new Date(y, mo - 1, d).getDay() + 1;   // JS 0 = Sunday -> MySQL 1 = Sunday
      for (const [key, day, start] of schedule) {
        if (day !== dayOfWeek) continue;
        dutyCount++;
        // Each sample case lands in its own week, so it always happens exactly once:
        if (key === 'treasurer' && daysAgo > 21 && daysAgo <= 28) continue;   // one missed duty (4 weeks ago)
        const late = ARRIVALS[dutyCount % ARRIVALS.length];
        const forgotTimeOut = key === 'pro' && daysAgo > 14 && daysAgo <= 21;  // one missing time-out (3 weeks ago)
        const timeOut = forgotTimeOut ? null : at(date, start, 240);
        await conn.query(
          `INSERT INTO office_logs (user_id, log_type, log_date, time_in, time_out, is_late)
           VALUES (?, 'duty', ?, ?, ?, ?)`,
          [ids[key], date, at(date, start, late), timeOut, late > 15 ? 1 : 0]
        );
      }
      // Visits: the Secretary drops by on Mondays, the PIO on Fridays (one hour each)
      const visits = { 2: ['secretary', '15:00'], 6: ['pro', '10:30'] };
      if (visits[dayOfWeek]) {
        const [key, time] = visits[dayOfWeek];
        await conn.query(
          `INSERT INTO office_logs (user_id, log_type, log_date, time_in, time_out)
           VALUES (?, 'visit', ?, ?, ?)`,
          [ids[key], date, at(date, time, 0), at(date, time, 60)]
        );
      }
    }

    // ---------- SASO review demo (C30): fake CCS-CSC and CTDE-SC records waiting for SASO ----------
    const CCS = orgIds['CCS-CSC'];
    await conn.query(
      `INSERT INTO events (org_id, title, description, venue, event_date, start_time, end_time, capacity,
         status, created_by, reviewed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'saso_review', ?, ?)`,
      [CCS, 'Web Development Workshop', 'A hands-on afternoon: build and publish a first web page.',
        'CSPC Auditorium', weekdayFromToday(18), '13:00', '16:00', 40, ids.mika, ids.mika]
    );
    // Already checked by the SASO moderator: the SASO head can approve it
    await conn.query(
      `INSERT INTO events (org_id, title, description, venue, event_date, start_time, capacity,
         status, created_by, reviewed_by, saso_endorsed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'saso_review', ?, ?, ?)`,
      [CCS, 'Tech Talk: Careers in IT', 'Alumni share what working in the IT industry is like.',
        'CSPC Amphitheater', weekdayFromToday(25), '09:00', 30, ids.mika, ids.mika, ids.sasoModerator]
    );
    // C86: the required documents of an on-campus activity (Student Handbook Appendix IV). The Tech Talk has
    // all of them (the SASO head can approve it); the workshop still misses two (SASO sees the gap).
    const ON_CAMPUS_DOCS = ['permission_to_conduct', 'adviser_endorsement', 'proposal', 'budget', 'participants', 'program', 'house_rules', 'responsibility_slip'];
    for (const [title, docs] of [['Tech Talk: Careers in IT', ON_CAMPUS_DOCS], ['Web Development Workshop', ON_CAMPUS_DOCS.slice(0, 5)]]) {
      const [[ev]] = await conn.query('SELECT id FROM events WHERE title = ?', [title]);
      for (const key of docs) {
        await conn.query(
          "INSERT INTO event_documents (event_id, doc_key, file_name, file_type, uploaded_by) VALUES (?, ?, ?, 'pdf', ?)",
          [ev.id, key, samplePdf(`${title} - ${key}`, 'event-docs'), ids.mika]
        );
      }
    }
    const [yecReport] = await conn.query(
      `INSERT INTO financial_reports (org_id, title, school_year, period_start, period_end, notes,
         status, created_by, reviewed_by)
       VALUES (?, ?, '2026-2027', ?, ?, ?, 'saso_review', ?, ?)`,
      [CCS, 'Coding Bootcamp Liquidation', '2026-08-01', '2026-08-15', 'Fake sample report for the SASO review demo.',
        ids.rafael, ids.mika]
    );
    for (const [item, receiptNo, particulars, amount] of [
      ['Boxes and tape', '00412', 'Sample Hardware', 180.00],
      ['Posters', '10087', 'Sample Print Shop', 350.00]
    ]) {
      await conn.query(
        `INSERT INTO financial_report_expenses (report_id, item, receipt_no, receipt_date, particulars, amount)
         VALUES (?, ?, ?, '2026-08-10', ?, ?)`,
        [yecReport.insertId, item, receiptNo, particulars, amount]
      );
    }

    // Accreditation SY 2026-2027: CCS-CSC approved (all documents in), CTDE-SC sent and waiting
    // The same keys as accreditationModel.ITEMS. C65: every demo document is a small FAKE PDF in
    // uploads-private/accreditation/ (git-ignored), so the SASO pages have files to open.
    // The reset deleted every accreditation row, so the old files in that folder belong to nothing: remove them.
    fs.rmSync(ACCREDITATION_DIR, { recursive: true, force: true });
    const ITEM_KEYS = ['constitution', 'officer_list', 'member_list', 'adviser_letter', 'action_plan',
      'financial_statement', 'org_structure', 'assembly_minutes', 'accomplishment_report'];
    const [ccsAccr] = await conn.query(
      `INSERT INTO accreditations (org_id, school_year, status, submitted_by, submitted_at, reviewed_by, decided_by, decided_at)
       VALUES (?, ?, 'approved', ?, ?, ?, ?, ?)`,
      [CCS, schoolYear, ids.mika, dayFromToday(-40), ids.sasoModerator, ids.sasoAdmin, dayFromToday(-35)]
    );
    const [ctdeAccr] = await conn.query(
      `INSERT INTO accreditations (org_id, school_year, status, org_remarks, submitted_by, submitted_at)
       VALUES (?, ?, 'submitted', ?, ?, ?)`,
      [orgIds['CTDE-SC'], schoolYear, 'We will bring the documents on Friday.', ids.joshua, dayFromToday(-2)]
    );
    for (const key of ITEM_KEYS) {
      await conn.query(
        `INSERT INTO accreditation_items (accreditation_id, item_key, file_name, file_type, uploaded_by, uploaded_at,
           is_received, received_by, received_at)
         VALUES (?, ?, ?, 'pdf', ?, ?, 1, ?, ?)`,
        [ccsAccr.insertId, key, samplePdf(`CCS-CSC ${key}`), ids.mika, dayFromToday(-41), ids.sasoModerator, dayFromToday(-37)]
      );
      await conn.query(
        `INSERT INTO accreditation_items (accreditation_id, item_key, file_name, file_type, uploaded_by, uploaded_at)
         VALUES (?, ?, ?, 'pdf', ?, ?)`,
        [ctdeAccr.insertId, key, samplePdf(`CTDE-SC ${key}`), ids.joshua, dayFromToday(-3)]
      );
    }

    // ---------- F1 demo (C41): venues, an overdue report, last year's roster ----------
    // Events at a campus venue are linked to it, so the double-booking check (FR-ACT-01) applies
    for (const [title, venueName] of [
      ['Leadership Training Seminar', 'CSPC Gymnasium'],
      ['Web Development Workshop', 'CSPC Auditorium'],
      ['Tech Talk: Careers in IT', 'CSPC Amphitheater']
    ]) {
      await conn.query(
        `UPDATE events e JOIN venues v ON v.name = ? SET e.venue_id = v.id, e.venue = v.name WHERE e.title = ?`,
        [venueName, title]
      );
    }
    // A CCS-CSC event 10 days ago that was never reported: overdue on the compliance page (FR-ACT-04)
    await conn.query(
      `INSERT INTO events (org_id, title, description, venue, event_date, start_time, capacity,
         status, created_by, reviewed_by, saso_endorsed_by, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?, ?)`,
      [CCS, 'Freshmen Coding Orientation', 'An introduction to the computer labs and the coding club.',
        'Computer Laboratory 1', dayFromToday(-10), '13:00', 60, ids.mika, ids.mika, ids.sasoModerator, dayFromToday(-20)]
    );
    // The SSC is accredited this school year (it shows as compliant)
    const [sscAccr] = await conn.query(
      `INSERT INTO accreditations (org_id, school_year, status, submitted_by, submitted_at, reviewed_by, decided_by, decided_at)
       VALUES (?, ?, 'approved', ?, ?, ?, ?, ?)`,
      [SSC, schoolYear, president, dayFromToday(-60), ids.sasoModerator, ids.sasoAdmin, dayFromToday(-55)]
    );
    for (const key of ITEM_KEYS) {
      await conn.query(
        `INSERT INTO accreditation_items (accreditation_id, item_key, is_received, received_by, received_at)
         VALUES (?, ?, 1, ?, ?)`,
        [sscAccr.insertId, key, ids.sasoModerator, dayFromToday(-57)]
      );
    }
    // CCS-CSC's roster last school year (FR-TRM-01): Aisha was a member then, so "carry over" adds her
    for (const [userKey, position] of [['mika', 'secretary'], ['rafael', 'member'], ['aisha', 'member']]) {
      await conn.query(
        `INSERT INTO org_members (org_id, user_id, school_year, position, status, decided_by, decided_at)
         VALUES (?, ?, '2025-2026', ?, 'active', ?, ?)`,
        [CCS, ids[userKey], position, ids.sasoAdmin, dayFromToday(-400)]
      );
    }

    // ---------- F2 demo (C42): attendance, evaluations, an event today ----------
    // Three students attended the Freshmen Welcome Assembly; two evaluated it (fake answers)
    const [[assembly]] = await conn.query("SELECT id FROM events WHERE title = 'Freshmen Welcome Assembly'");
    for (const key of ['paolo', 'aisha', 'liza']) {
      await conn.query('INSERT IGNORE INTO event_registrations (event_id, user_id) VALUES (?, ?)', [assembly.id, ids[key]]);
      await conn.query('INSERT INTO event_attendance (event_id, user_id, recorded_at) VALUES (?, ?, ?)',
        [assembly.id, ids[key], `${dayFromToday(-30)} 13:20:00`]);
    }
    for (const [key, r1, r2, r3, comment] of [
      ['paolo', 5, 4, 4, 'The campus tour was the best part.'],
      ['aisha', 4, 3, 5, null]
    ]) {
      await conn.query(
        `INSERT INTO event_evaluations (event_id, user_id, rating_content, rating_organization, rating_venue, comment)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [assembly.id, ids[key], r1, r2, r3, comment]
      );
    }
    // An SSC event TODAY that Paolo registered for: open attendance and type the code (FR-ATT-01)
    const [[court]] = await conn.query("SELECT id, name FROM venues WHERE name = 'CSPC Gymnasium'");
    const [todayEvent] = await conn.query(
      `INSERT INTO events (org_id, title, description, venue, venue_id, event_date, start_time, end_time, capacity,
         status, created_by, reviewed_by, saso_endorsed_by, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?, NOW())`,
      [SSC, 'SSC General Assembly', 'Updates from the council and an open forum for every student.',
        court.name, court.id, dayFromToday(0), '15:00', '17:00', 200, pro, vpInternal, ids.sasoModerator]
    );
    await conn.query('INSERT INTO event_registrations (event_id, user_id) VALUES (?, ?)', [todayEvent.insertId, paolo]);

    // ---------- C68: post-activity reports. The completed demo events count as verified; one waits for SASO ----------
    await conn.query(
      "UPDATE events SET report_review = 'verified', report_reviewed_by = ?, report_reviewed_at = report_submitted_at WHERE status = 'completed'",
      [ids.sasoAdmin]
    );
    await conn.query(
      "UPDATE events SET report_review = 'pending', report_reviewed_by = NULL, report_reviewed_at = NULL WHERE title = 'Freshmen Welcome Assembly'"
    );

    // ---------- F3 demo (C44): a SASO note and a dues payment (fake) ----------
    await conn.query('INSERT INTO org_notes (org_id, body, created_by) VALUES (?, ?, ?)',
      [CCS, 'Reminded the President by phone about the overdue post-activity report.', ids.sasoModerator]);
    await conn.query(
      `INSERT INTO membership_dues (org_id, user_id, school_year, amount, paid_on, recorded_by)
       VALUES (?, ?, ?, 50.00, ?, ?)`,
      [SSC, paolo, schoolYear, dayFromToday(-20), treasurer]
    );

    // ---------- C47 / C52 demo (fake): a full event with a waitlist, and a concern sent to CCS-CSC ----------
    const [fullEvent] = await conn.query(
      `INSERT INTO events (org_id, title, description, venue, event_date, start_time, end_time, capacity,
         status, created_by, reviewed_by, saso_endorsed_by, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 2, 'published', ?, ?, ?, NOW())`,
      [SSC, 'Campus Clean-up Drive', 'A morning of cleaning the campus grounds together. Only two slots in this sample.',
        'Main gate', dayFromToday(10), '07:00', '10:00', pro, vpInternal, ids.sasoModerator]
    );
    for (const userId of [ids.aisha, liza]) {
      await conn.query('INSERT INTO event_registrations (event_id, user_id) VALUES (?, ?)', [fullEvent.insertId, userId]);
    }
    await conn.query('INSERT INTO event_waitlist (event_id, user_id) VALUES (?, ?)', [fullEvent.insertId, paolo]);
    const [ccsConcern] = await conn.query(
      `INSERT INTO concerns (org_id, user_id, category, subject, message, status)
       VALUES (?, ?, 'facilities', ?, ?, 'submitted')`,
      [CCS, ids.aisha, 'Computer Lab 2 projector is dim', 'The projector in Computer Lab 2 is hard to read from the back rows.']
    );
    await conn.query(
      "UPDATE concerns SET reference_no = CONCAT('C-', YEAR(created_at), '-', LPAD(id, 4, '0')) WHERE id = ?",
      [ccsConcern.insertId]
    );

    // ---------- DAGI, the help assistant (C90): starter FAQ and tutorials SASO staff can edit ----------
    // Tutorials: one step per line ("\n" between steps).
    const dagiEntries = [
      ['faq', 'How do I join an organization?',
        'Open Organizations, choose the organization, and press "Join". You can also ask for an officer position there. The organization\'s President approves your request. Councils and college clubs accept only students of their college.',
        'join, member, membership, apply, sali, sumali, organization, org, club, council', '/orgs'],
      ['faq', 'Why can I not join an organization of another college?',
        'College councils and college clubs are only for students of that college (for example, CCS students cannot join a CTHBM club). The SSC is open to every student. Check that your college and program are correct in Settings.',
        'college, department, cannot, restriction, ccs, cthbm, ctde, program', '/settings'],
      ['faq', 'How do I register for an event?',
        'Open the event and press "Save my spot". Registration is open while the event is published, the date has not passed, and there is space. If it is full you can join the waitlist.',
        'register, event, activity, spot, slot, join, waitlist, attend', '/events'],
      ['faq', 'What do I need for an off-campus activity or field trip?',
        'Before you can register for an off-campus, overnight, outreach or field-trip activity, upload two documents on the event page: your parent\'s or guardian\'s signed permit and a medical certificate. Each one can be for that activity only or for the whole semester.',
        'parent, permit, consent, medical, certificate, med cert, field trip, off-campus, overnight, outreach, waiver', '/events'],
      ['faq', 'How do I send a concern and follow it up?',
        'Log in, open Concerns, and fill in the form. You may send it anonymously. You get a reference number (like C-2026-0001); use "Track a concern" with that number to see its status and the response.',
        'concern, complaint, report, problem, track, reference, anonymous, reklamo', '/concerns'],
      ['faq', 'I forgot my password. What do I do?',
        'On the log-in page, choose "Forgot password", enter your school e-mail, and follow the link sent to your inbox. The link works once and for a short time.',
        'password, forgot, reset, login, log in, account, cannot log in', '/forgot-password'],
      ['faq', 'How do I change my college, program, year or section?',
        'Open Settings from your account menu and update your school details. These decide which organizations you can join.',
        'settings, profile, program, year, section, college, update, change', '/settings'],
      ['faq', 'Which documents does an activity proposal need?',
        'Every activity needs the Permission to Conduct form, the adviser\'s signed endorsement, the proposal, the budget, the list of participants, the program, house rules and the Responsibility Acceptance Slip. Off-campus activities also need the CMO 63 form; overnight, outreach and field trips also need the syllabus. SASO approves only when every document is uploaded.',
        'proposal, documents, requirements, activity, permit to conduct, adviser, cmo, syllabus, approval', '/manage/events'],
      ['faq', 'How many days before the activity should we send the proposal?',
        'The Student Handbook asks for at least 5 days for on-campus activities, 10 days for off-campus and overnight activities, and 15 days for outreach and field trips. A late proposal is still accepted, but SASO sees that it was filed late.',
        'deadline, days, before, late, filing, how early, proposal, submit', '/manage/events'],
      ['faq', 'Can we hold an activity during exams?',
        'No. Activities cannot be held during major examinations or in the week before them. The event form refuses those dates; see the Calendar for the exam weeks SASO entered.',
        'exam, exams, midterm, midterms, finals, blackout, during, event during, activity during, schedule, date, not allowed', '/calendar'],
      ['faq', 'Why can our organization not send a proposal to SASO?',
        'Only organizations accredited for this school year can send activity proposals to SASO. The President should finish and send the accreditation first (Manage > Accreditation).',
        'accredited, accreditation, not accredited, cannot send, proposal, blocked, saso', '/manage/accreditation'],
      ['faq', 'What happens after an off-campus activity?',
        'Within 5 days, file the post-activity report (what happened and how many attended). The President also files a short safety report: "no incident", or what happened and what was done.',
        'after, report, post-activity, accomplishment, safety, incident, completed', '/manage/events'],
      ['tutorial', 'Tutorial: accreditation step by step',
        'The President opens Manage > Accreditation and starts this school year\'s application.\nEvery officer uploads the required documents (PDF, JPG or PNG).\nThe President checks the list and presses "Send to SASO".\nSASO staff review it; if something is missing it comes back with remarks.\nFix it, send it again, and wait for the SASO head\'s approval.',
        'accreditation, accredited, accredit, get accredited, how to, steps, tutorial, documents, renew, guide', '/manage/accreditation'],
      ['tutorial', 'Tutorial: from activity proposal to approval',
        'The PRO or President creates the activity in Manage > Events and picks the kind of activity.\nOfficers upload every required document on the activity page.\nThe PRO submits it; the VP for Internal Affairs or the President approves it and sends it to SASO.\nSASO staff review it; the SASO head approves it, and it is published.\nAfter the activity, file the post-activity report (and the safety report for off-campus activities).',
        'proposal, activity, event, how to, steps, tutorial, approval, guide, create', '/manage/events'],
      ['tutorial', 'Tutorial: joining a field trip',
        'Open the field trip in Events.\nUnder "Before you register", upload your parent\'s signed permit.\nUpload your medical certificate.\nPress "Save my spot".\nCome on the day and enter the attendance code the officers show.',
        'field trip, how to, steps, tutorial, register, permit, medical, join', '/events'],
      ['tutorial', 'Tutorial: creating your account',
        'Press "Register" at the top of the page.\nUse your @my.cspc.edu.ph school e-mail and your student number.\nChoose your college, program, year and section.\nYour request to join your college council is sent for you (you may ask for an officer position), then finish and log in.',
        'register, account, sign up, create account, new student, how to, tutorial', '/register']
    ];
    // C93: elections
    dagiEntries.push(
      ['faq', 'How do I vote in my organization\'s election?',
        'Open your Dashboard: an open election shows "Vote now". Choose one candidate (or Abstain) for each position, tick the box and press "Cast my vote". Only active members vote, once. The election appears when voting starts. Your ballot is secret: only the number of votes is kept. The count is valid when at least 50% + 1 of the members vote.',
        'vote, voting, election, ballot, candidate, elect, officers, poll', '/elections'],
      ['tutorial', 'Tutorial: running an officer election (President or Governor)',
        'Students file their candidacy with SASO.\nThe SASO head creates the election and sets the voting dates (about three weeks before the school year ends). You see nothing until the SASO head hands it to your council; you get a notification.\nOpen Elections in your officer menu (President or Secretary) and enter each candidate SASO approved, with their student number.\nWait for the SASO head to name the 3 COMELEC members.\nThe SASO head checks it and publishes it (until then nobody else sees it); members see it when voting starts.\nAfter voting ends (valid with 50% + 1 turnout), the COMELEC certifies the count and the SASO head proclaims the winners.\nThe winners take office when SASO starts the new school year, after graduation.',
        'election, run, candidates, ballot, how to, tutorial, governor, president, proclaim', '/manage/elections']
    );
    for (const [kind, question, answer, keywords, link] of dagiEntries) {
      await conn.query(
        'INSERT INTO dagi_faqs (kind, question, answer, keywords, link, updated_by) VALUES (?, ?, ?, ?, ?, ?)',
        [kind, question, answer, keywords, link, ids.sasoModerator]
      );
    }

    // C98: the demo accounts see the DAGITAB story page on their first login. The automated tests log in
    // hundreds of times and check where login normally lands, so there every account counts as welcomed
    // (tests/welcome.test.js sets one back to NULL to test the first login).
    if (process.env.NODE_ENV === 'test') await conn.query('UPDATE users SET welcome_seen_at = NOW()');

    console.log(`Seed complete: ${users.length} users, ${organizations.length} organizations, ${members.length} memberships.`);
    console.log(`Pending SSC membership request: Liza Ramos (id ${liza}).`);
    console.log('SASO demo logins: caacbang@my.cspc.edu.ph (admin), saso.staff.demo@cspc.edu.ph (moderator);');
    console.log('system administrator: superadmin.demo@cspc.edu.ph.');
    console.log(`Office code for check-in: ${officeCode} (the President can regenerate it).`);
    console.log('All demo accounts use the SEED_PASSWORD from .env.');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
