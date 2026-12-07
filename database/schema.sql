-- CSPC Student Organization Management System - database schema
-- Round 2 (C28): many organizations; the SSC is organization #1.
-- Works on MySQL 8 and MariaDB 10.4+ (XAMPP).
-- WARNING: running this file DELETES all existing data in ssc_db.

CREATE DATABASE IF NOT EXISTS ssc_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE ssc_db;

-- Drop children before parents so foreign keys do not block the drop
DROP TABLE IF EXISTS election_comelec;
DROP TABLE IF EXISTS election_voters;
DROP TABLE IF EXISTS election_candidates;
DROP TABLE IF EXISTS elections;
DROP TABLE IF EXISTS user_devices;
DROP TABLE IF EXISTS site_notice;
DROP TABLE IF EXISTS upload_reports;
DROP TABLE IF EXISTS upload_flags;
DROP TABLE IF EXISTS ai_moderation_usage;   -- C113: no longer used (no AI); dropped so older databases are cleaned
DROP TABLE IF EXISTS org_invitations;
DROP TABLE IF EXISTS dagi_ai_usage;         -- C113: no longer used (no AI)
DROP TABLE IF EXISTS dagi_questions;
DROP TABLE IF EXISTS dagi_faqs;
DROP TABLE IF EXISTS event_safety_reports;
DROP TABLE IF EXISTS participant_documents;
DROP TABLE IF EXISTS event_documents;
DROP TABLE IF EXISTS exam_periods;
DROP TABLE IF EXISTS school_year_setting;
DROP TABLE IF EXISTS org_violations;
DROP TABLE IF EXISTS reminder_log;
DROP TABLE IF EXISTS accreditation_deadlines;
DROP TABLE IF EXISTS event_partners;
DROP TABLE IF EXISTS review_history;
DROP TABLE IF EXISTS president_nominations;
DROP TABLE IF EXISTS event_waitlist;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS password_resets;
DROP TABLE IF EXISTS event_evaluations;
DROP TABLE IF EXISTS memo_recipients;
DROP TABLE IF EXISTS memos;
DROP TABLE IF EXISTS closed_school_years;
DROP TABLE IF EXISTS membership_dues;
DROP TABLE IF EXISTS saso_forms;
DROP TABLE IF EXISTS org_notes;
DROP TABLE IF EXISTS event_attendance;
DROP TABLE IF EXISTS audit_log;
DROP TABLE IF EXISTS accreditation_items;
DROP TABLE IF EXISTS accreditations;
DROP TABLE IF EXISTS org_members;
DROP TABLE IF EXISTS office_logs;
DROP TABLE IF EXISTS duty_schedule;
DROP TABLE IF EXISTS office_code;
DROP TABLE IF EXISTS documents;
DROP TABLE IF EXISTS resolutions;
DROP TABLE IF EXISTS financial_report_sales;
DROP TABLE IF EXISTS financial_report_expenses;
DROP TABLE IF EXISTS financial_reports;
DROP TABLE IF EXISTS budget_items;
DROP TABLE IF EXISTS annual_budgets;
DROP TABLE IF EXISTS item_loans;
DROP TABLE IF EXISTS transactions;
DROP TABLE IF EXISTS items;
DROP TABLE IF EXISTS concerns;
DROP TABLE IF EXISTS event_videos;
DROP TABLE IF EXISTS event_photos;
DROP TABLE IF EXISTS event_registrations;
DROP TABLE IF EXISTS announcement_videos;
DROP TABLE IF EXISTS announcement_photos;
DROP TABLE IF EXISTS announcements;   -- C76: before events (a news post may link to an event)
DROP TABLE IF EXISTS events;
DROP TABLE IF EXISTS officers;
DROP TABLE IF EXISTS committees;
DROP TABLE IF EXISTS org_about;
DROP TABLE IF EXISTS about_ssc;  -- Round 1 name, kept so old databases are cleaned
DROP TABLE IF EXISTS venues;
DROP TABLE IF EXISTS organizations;
DROP TABLE IF EXISTS users;

-- ---------------------------------------------------------------
-- users: login accounts. Everyone starts as a student.
-- role holds only SYSTEM-WIDE roles (C32): saso_moderator (SASO staff), saso_admin (SASO head)
-- and superadmin (system administrator outside SASO). Officer positions are per organization
-- and live in org_members (C28).
-- ---------------------------------------------------------------
CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_no VARCHAR(20) NULL,            -- NULL for SASO and superadmin accounts (not students)
  first_name VARCHAR(60) NOT NULL,
  last_name VARCHAR(60) NOT NULL,
  email VARCHAR(120) NOT NULL,
  password_hash CHAR(60) NOT NULL,
  role ENUM('student', 'saso_moderator', 'saso_admin', 'superadmin') NOT NULL DEFAULT 'student',
  is_active TINYINT(1) NOT NULL DEFAULT 1,     -- 0 = locked or deactivated by the superadmin (FR-SU-01/02)
  privacy_consent_at DATETIME NULL,            -- when the user accepted the privacy notice (FR-PRV-01)
  -- C75: a student's department (college code), program, year level and section. NULL for office
  -- accounts. Allow-listed in models/collegeModel.js; the college decides which organizations they may join.
  college VARCHAR(10) NULL,
  program VARCHAR(12) NULL,
  year_level TINYINT UNSIGNED NULL,
  section VARCHAR(10) NULL,
  photo_path VARCHAR(255) NULL,                -- C112: profile picture, '/uploads/avatars/...'; NULL = initials
  -- C92: set when the person first enters an e-mailed sign-in code (proves they own the mailbox)
  email_verified_at DATETIME NULL,
  -- C92: the superadmin may let one account sign in WITHOUT the e-mailed code until this time
  -- (when e-mail is failing). Cleared when it is used.
  login_bypass_until DATETIME NULL,
  -- C92a: 1 = signing in needs the e-mailed code (every new account); 0 = password only (demo accounts)
  two_factor TINYINT(1) NOT NULL DEFAULT 1,
  -- C98: when this account first logged in and was shown the DAGITAB story page (/welcome); NULL = not yet
  welcome_seen_at DATETIME NULL,
  -- C102: when the superadmin deleted this account while it had records. The login and every personal detail
  -- are erased (the row shows "Deleted account"); the records it made stay, so history stays true.
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_student_no (student_no),
  UNIQUE KEY uq_users_email (email),
  CONSTRAINT chk_users_year_level CHECK (year_level IS NULL OR year_level BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- organizations (C28): every student-led organization SASO oversees. The SSC is id 1.
-- The category values are a default until the SASO interview (question A2) confirms them.
-- ---------------------------------------------------------------
CREATE TABLE organizations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  acronym VARCHAR(20) NOT NULL,
  category ENUM('student_government', 'academic', 'non_academic') NOT NULL,
  status ENUM('pending', 'active', 'probation', 'suspended', 'inactive') NOT NULL DEFAULT 'pending',
  status_reason VARCHAR(500) NULL,         -- C66: why SASO suspended it (required for 'suspended')
  status_changed_at DATETIME NULL,
  description VARCHAR(1000) NULL,
  adviser_name VARCHAR(120) NULL,          -- advisers do not log in (Won't, C30)
  adviser_email VARCHAR(120) NULL,
  logo_path VARCHAR(255) NULL,             -- directory logo (FR-DIR-01); NULL = acronym badge
  cover_path VARCHAR(255) NULL,            -- C66: wide cover photo on the organization page; NULL = none
  semester_dues DECIMAL(10, 2) NULL,       -- C71: membership fee per semester from its constitution; NULL = not set
  college VARCHAR(10) NULL,                -- C75: set = only students of this college may join; NULL = open to all
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_organizations_name (name),
  UNIQUE KEY uq_organizations_acronym (acronym),
  INDEX idx_organizations_status (status, category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- org_members (C28, C33): who belongs to which organization, with which position, in which
-- school year. A student can be Treasurer of one organization and a member of another.
-- A new school year adds new rows; the previous year's officers are kept (FR-TRM-01).
-- "Only one active President per organization per year" is checked in the route (R2):
-- MySQL cannot put a UNIQUE on only some rows.
-- ---------------------------------------------------------------
CREATE TABLE org_members (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  school_year CHAR(9) NOT NULL,            -- e.g. '2026-2027'
  position ENUM('member', 'president', 'vp_internal', 'pro', 'treasurer', 'secretary', 'property_custodian', 'auditor')
    NOT NULL DEFAULT 'member',               -- auditor: C69
  -- C74: the officer position the student asked for when joining (NULL = an ordinary member).
  -- Never 'president' (the SASO head assigns it). The org President decides when approving.
  requested_position ENUM('vp_internal', 'pro', 'treasurer', 'secretary', 'property_custodian', 'auditor') NULL,
  status ENUM('pending', 'active', 'rejected') NOT NULL DEFAULT 'pending',
  decided_by INT UNSIGNED NULL,            -- who approved or rejected the request
  decided_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_org_members (org_id, user_id, school_year),   -- one row per person per org per year
  INDEX idx_org_members_user (user_id, status),
  INDEX idx_org_members_position (org_id, school_year, position, status),
  CONSTRAINT chk_org_members_year CHECK (school_year REGEXP '^[0-9]{4}-[0-9]{4}$'),
  CONSTRAINT fk_org_members_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_org_members_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_org_members_decider FOREIGN KEY (decided_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- venues (C33, FR-ACT-02): the campus venues list managed by the SASO admin, used for the
-- venue conflict check. An event with venue_id NULL is "to be announced" or off-campus.
-- ---------------------------------------------------------------
-- C64: each venue has its own opening hours and the weekdays it can be booked; the SASO admin edits them.
CREATE TABLE venues (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  open_time TIME NOT NULL DEFAULT '07:00:00',    -- an event may not start before this
  close_time TIME NOT NULL DEFAULT '21:00:00',   -- an event must end by this
  open_days SET('sun','mon','tue','wed','thu','fri','sat') NOT NULL DEFAULT 'mon,tue,wed,thu,fri,sat',
  is_active TINYINT(1) NOT NULL DEFAULT 1,  -- retired venues stay for old events
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_venues_name (name),
  CONSTRAINT chk_venues_hours CHECK (open_time < close_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- org_about: each organization's About page (overview, mission, vision, goals).
-- At most one row per organization, edited by that organization's President.
-- Round 1 had one row for the SSC (about_ssc); C28 made it per organization.
-- ---------------------------------------------------------------
CREATE TABLE org_about (
  org_id INT UNSIGNED PRIMARY KEY,
  overview TEXT NOT NULL,
  mission TEXT NOT NULL,
  vision TEXT NOT NULL,
  goals TEXT NOT NULL,          -- one goal per line; the About page shows them as a list (a, b, c...)
  history TEXT NULL,            -- C66: history and background (optional)
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_about_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE CASCADE,
  CONSTRAINT fk_about_editor FOREIGN KEY (updated_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- committees and officers: the public directory (separate from users)
-- ---------------------------------------------------------------
CREATE TABLE committees (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,            -- the organization this belongs to (C28)
  name VARCHAR(100) NOT NULL,
  description VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_committees_name (org_id, name),
  CONSTRAINT fk_committees_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE officers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,            -- the organization this belongs to (C28)
  full_name VARCHAR(120) NOT NULL,
  position VARCHAR(100) NOT NULL,
  committee_id INT UNSIGNED NULL,
  term VARCHAR(20) NOT NULL,
  photo_path VARCHAR(255) NULL,   -- e.g. /img/officers/president.jpg (C16); NULL = show initials
  -- Optional link to the officer's login (C25), so office pages can show the directory photo.
  -- Directory entries stay separate from logins; NULL = not linked (initials are shown).
  user_id INT UNSIGNED NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_officers_user (org_id, user_id), -- one directory entry per login per org (NULLs allowed)
  INDEX idx_officers_order (sort_order),
  CONSTRAINT fk_officers_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_officers_committee FOREIGN KEY (committee_id)
    REFERENCES committees (id) ON DELETE SET NULL,
  CONSTRAINT fk_officers_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- announcements: draft -> pending -> published (pending -> draft + remarks)
-- ---------------------------------------------------------------
CREATE TABLE announcements (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,            -- the organization this belongs to (C28)
  title VARCHAR(150) NOT NULL,
  category ENUM('general', 'academic', 'advisory', 'opportunity') NOT NULL DEFAULT 'general',
  -- who may read it once published (C55): everyone, or only the organization's active members
  -- (its officers and SASO staff can always read it)
  audience ENUM('all', 'members') NOT NULL DEFAULT 'all',
  body TEXT NOT NULL,
  news_date DATE NOT NULL,                -- the date shown on the post, set by the PRO (C24)
  -- C76: one attached file (PDF/JPG/PNG) in uploads-private/attachments; the name is chosen by the server
  attachment_file VARCHAR(64) NULL,
  attachment_type ENUM('pdf', 'jpg', 'png') NULL,
  attachment_label VARCHAR(150) NULL,
  -- C76: a recap of one of this organization's past events (NULL = not about an event).
  -- The FOREIGN KEY is added after the events table (see the ALTER TABLE below it).
  event_id INT UNSIGNED NULL,
  status ENUM('draft', 'pending', 'published') NOT NULL DEFAULT 'draft',
  review_remarks VARCHAR(500) NULL,
  created_by INT UNSIGNED NOT NULL,
  reviewed_by INT UNSIGNED NULL,
  published_at DATETIME NULL,
  -- scheduled publishing (C56): an approved post stays hidden until this moment; NULL = at once
  publish_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_announcements_status (status, published_at),
  INDEX idx_announcements_org (org_id, status),
  CONSTRAINT fk_announcements_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_announcements_author FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_announcements_reviewer FOREIGN KEY (reviewed_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Posters (pubmats) of an announcement; sort_order 1 is the cover. Several rows = a carousel.
-- Same idea as event_photos: the files are in public/newsimg/ (decision C2: no uploads).
CREATE TABLE announcement_photos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  announcement_id INT UNSIGNED NOT NULL,
  file_path VARCHAR(255) NOT NULL,
  caption VARCHAR(150) NULL,
  sort_order INT UNSIGNED NOT NULL,
  UNIQUE KEY uq_announcement_photo_order (announcement_id, sort_order),
  CONSTRAINT fk_announcement_photos_announcement FOREIGN KEY (announcement_id)
    REFERENCES announcements (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Videos the PRO uploads to an announcement (C21). The title is required: it names the
-- video for screen readers and is shown under the player.
CREATE TABLE announcement_videos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  announcement_id INT UNSIGNED NOT NULL,
  file_path VARCHAR(255) NOT NULL,
  title VARCHAR(150) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_announcement_videos (announcement_id),
  CONSTRAINT fk_announcement_videos_announcement FOREIGN KEY (announcement_id)
    REFERENCES announcements (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- events: draft -> pending -> published -> completed / cancelled
-- ---------------------------------------------------------------
CREATE TABLE events (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,            -- the organization this belongs to (C28)
  title VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  -- C86 (Student Handbook ch. 6): the kind of activity decides its required documents, how many days
  -- before it should be filed, and whether parents' permits are needed
  activity_type ENUM('on_campus', 'off_campus', 'overnight', 'outreach', 'field_trip') NOT NULL DEFAULT 'on_campus',
  sent_to_saso_at DATETIME NULL,         -- C86: when the organization sent it to SASO (the filing date)
  venue VARCHAR(150) NULL,               -- optional; NULL = "to be announced" (C22); free text for off-campus
  venue_id INT UNSIGNED NULL,            -- campus venue from the list (FR-ACT-02); used by the conflict check
  event_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NULL,
  capacity INT UNSIGNED NULL,            -- optional; NULL = no limit on registrations (C22)
  documentation TEXT NULL,               -- the post-activity report's narrative (FR-ACT-03)
  actual_attendance INT UNSIGNED NULL,   -- how many attended, from the post-activity report
  report_submitted_at DATETIME NULL,     -- when the report was filed (the event became completed)
  -- C68: SASO checks the report. NULL = filed before this existed; pending -> verified (SASO admin)
  -- or returned (with remarks) -> pending again when the organization fixes it. Verified = locked.
  report_review ENUM('pending', 'verified', 'returned') NULL,
  report_reviewed_by INT UNSIGNED NULL,
  report_reviewed_at DATETIME NULL,
  report_saso_remarks VARCHAR(500) NULL,
  attendance_code CHAR(6) NULL,          -- set while attendance is open on the event day (FR-ATT-01); NULL = closed
  -- saso_review (C30b): approved by the organization, waiting for SASO's activity approval
  status ENUM('draft', 'pending', 'saso_review', 'published', 'completed', 'cancelled') NOT NULL DEFAULT 'draft',
  review_remarks VARCHAR(500) NULL,
  created_by INT UNSIGNED NOT NULL,
  reviewed_by INT UNSIGNED NULL,
  saso_endorsed_by INT UNSIGNED NULL,    -- the SASO moderator who checked it; the SASO admin approves after
  -- activity permit (C60): 'AP-2026-0001', given when SASO approves; UNIQUE so no number is used twice
  permit_no VARCHAR(20) NULL,
  permit_conditions VARCHAR(500) NULL,     -- SASO's conditions printed on the permit (optional, C61)
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_events_status_date (status, event_date),
  INDEX idx_events_org (org_id, status),
  INDEX idx_events_venue_date (venue_id, event_date),   -- venue conflict check (FR-ACT-01)
  INDEX idx_events_report_review (report_review),        -- SASO's report queue (C68)
  UNIQUE KEY uq_events_permit (permit_no),
  CONSTRAINT fk_events_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT chk_events_capacity CHECK (capacity IS NULL OR capacity > 0),
  CONSTRAINT fk_events_author FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_events_reviewer FOREIGN KEY (reviewed_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_events_saso_endorser FOREIGN KEY (saso_endorsed_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_events_venue FOREIGN KEY (venue_id)
    REFERENCES venues (id) ON DELETE RESTRICT,
  CONSTRAINT fk_events_report_reviewer FOREIGN KEY (report_reviewed_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Co-hosted events (C59). The event's own org_id is the LEAD organization (the only one that edits it).
-- Each row adds one partner: another organization in the system (org_id, it must accept), or a group
-- outside the system (partner_name, text only, nobody to ask so it is 'accepted' at once).
-- The event goes to SASO only when no row is still 'invited'.
CREATE TABLE event_partners (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  org_id INT UNSIGNED NULL,                -- an organization in the system, or NULL for an outside group
  partner_name VARCHAR(150) NULL,          -- an outside group's name, or NULL for an organization
  partner_type ENUM('co-host', 'partner') NOT NULL DEFAULT 'co-host',
  status ENUM('invited', 'accepted', 'declined') NOT NULL DEFAULT 'invited',
  invited_by INT UNSIGNED NOT NULL,
  responded_by INT UNSIGNED NULL,
  responded_at DATETIME NULL,
  -- SASO verifies every accepted partner (C61) before it approves the activity. Only accepted AND
  -- verified partners are named on public pages and the permit, and only they see registrations.
  saso_status ENUM('pending', 'verified', 'rejected') NOT NULL DEFAULT 'pending',
  saso_verified_by INT UNSIGNED NULL,      -- the SASO staff member who verified or rejected it
  saso_verified_at DATETIME NULL,
  saso_remarks VARCHAR(500) NULL,          -- why SASO rejected it
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_event_partner_org (event_id, org_id),         -- the same organization once per event
  UNIQUE KEY uq_event_partner_name (event_id, partner_name),  -- the same outside group once per event
  INDEX idx_event_partners_org (org_id, status),
  CONSTRAINT chk_event_partner_one CHECK ((org_id IS NULL) <> (partner_name IS NULL)),
  CONSTRAINT fk_event_partners_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_event_partners_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_event_partners_inviter FOREIGN KEY (invited_by)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_event_partners_responder FOREIGN KEY (responded_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_event_partners_verifier FOREIGN KEY (saso_verified_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- C76: a news post may be a recap of an event (announcements is created before events, so the
-- link is added here). Deleting an event keeps the news post, without the link.
ALTER TABLE announcements
  ADD INDEX idx_announcements_event (event_id),
  ADD CONSTRAINT fk_announcements_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE SET NULL;

-- One row per student per event. UNIQUE blocks duplicate registration.
CREATE TABLE event_registrations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  registered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reminder_sent_at DATETIME NULL,   -- C49: the day-before reminder was sent (once)
  UNIQUE KEY uq_registration (event_id, user_id),
  INDEX idx_registrations_user (user_id),
  CONSTRAINT fk_registrations_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_registrations_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Photos of a completed event, shown as a gallery on the public event page.
-- Round 1 has no uploads (decision C2): the team places the image files in public/img/
-- and this table stores only the path, the order and an optional caption.
CREATE TABLE event_photos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  file_path VARCHAR(255) NOT NULL,
  caption VARCHAR(150) NULL,
  sort_order INT UNSIGNED NOT NULL,
  UNIQUE KEY uq_event_photo_order (event_id, sort_order),
  CONSTRAINT fk_event_photos_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Videos of a completed event (C21), uploaded by the PRO. Title required (see announcement_videos).
CREATE TABLE event_videos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  file_path VARCHAR(255) NOT NULL,
  title VARCHAR(150) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_event_videos (event_id),
  CONSTRAINT fk_event_videos_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- concerns: submitted -> under_review -> responded -> resolved
-- user_id NULL = anonymous (tracked by reference number only)
-- ---------------------------------------------------------------
CREATE TABLE concerns (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference_no VARCHAR(20) NULL,
  -- C52: the council the concern is sent to (before C52 every concern went to the SSC, id 1)
  org_id INT UNSIGNED NOT NULL DEFAULT 1,
  user_id INT UNSIGNED NULL,
  category ENUM('academic', 'facilities', 'student_services', 'other') NOT NULL,
  subject VARCHAR(150) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('submitted', 'under_review', 'responded', 'resolved') NOT NULL DEFAULT 'submitted',
  response TEXT NULL,
  responded_by INT UNSIGNED NULL,
  responded_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_concerns_reference (reference_no),
  INDEX idx_concerns_user (user_id),
  INDEX idx_concerns_status (status),
  INDEX idx_concerns_org (org_id, status),
  CONSTRAINT fk_concerns_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_concerns_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_concerns_responder FOREIGN KEY (responded_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- items: things students can borrow (managed by the Property Custodian / President)
-- ---------------------------------------------------------------
CREATE TABLE items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- C111: whose items. The SSC (1) lends to every student; a student council lends to its own active members.
  org_id INT UNSIGNED NOT NULL DEFAULT 1,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255) NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 1,
  -- Set by the Property Custodian (C19). "Units out" is computed from item_loans, never stored.
  status ENUM('available', 'unavailable') NOT NULL DEFAULT 'available',
  status_note VARCHAR(150) NULL,            -- why it is not available, e.g. "Under repair"
  photo_path VARCHAR(255) NULL,             -- uploaded by the Property Custodian (C27); NULL = blank placeholder
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_items_org_name (org_id, name),   -- C111: two councils may each have a "Projector"
  CONSTRAINT fk_items_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- transactions: one table for all three request types.
-- pending -> under_review -> approved / rejected -> completed; pending -> cancelled
-- Type-specific columns are NULL when they do not apply.
-- ---------------------------------------------------------------
CREATE TABLE transactions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference_no VARCHAR(20) NULL,
  user_id INT UNSIGNED NOT NULL,
  -- C111: the organization that handles it. Appointments are always the SSC (1); Item Borrowing takes its item's.
  org_id INT UNSIGNED NOT NULL DEFAULT 1,
  type ENUM('clearance_appointment', 'item_borrowing', 'ssc_appointment') NOT NULL,
  purpose VARCHAR(500) NOT NULL,
  preferred_date DATE NOT NULL,
  preferred_time TIME NULL,
  item_id INT UNSIGNED NULL,
  quantity INT UNSIGNED NULL,
  return_date DATE NULL,
  status ENUM('pending', 'under_review', 'approved', 'rejected', 'completed', 'cancelled')
    NOT NULL DEFAULT 'pending',
  remarks VARCHAR(500) NULL,
  reviewed_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_transactions_reference (reference_no),
  INDEX idx_transactions_user (user_id),
  INDEX idx_transactions_status (status),
  INDEX idx_transactions_org (org_id, status),
  CONSTRAINT fk_transactions_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_transactions_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_transactions_item FOREIGN KEY (item_id)
    REFERENCES items (id) ON DELETE SET NULL,
  CONSTRAINT fk_transactions_reviewer FOREIGN KEY (reviewed_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- financial_reports: Treasurer submits, President publishes.
-- Remaining balance is computed in SELECT (budget - expenses), never stored.
-- ---------------------------------------------------------------
-- ---------------------------------------------------------------
-- item_loans: the borrowing log kept by the Property Custodian (C19).
-- One row per handover. Out = returned_at IS NULL. The last borrower of an item is
-- simply its newest row. transaction_id links to the approved online request;
-- NULL means a walk-in loan recorded at the office.
-- ---------------------------------------------------------------
CREATE TABLE item_loans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id INT UNSIGNED NOT NULL,
  borrower_id INT UNSIGNED NOT NULL,
  transaction_id INT UNSIGNED NULL,
  quantity INT UNSIGNED NOT NULL,
  released_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  released_by INT UNSIGNED NULL,
  due_date DATE NOT NULL,
  returned_at DATETIME NULL,
  returned_by INT UNSIGNED NULL,
  return_condition ENUM('good', 'damaged', 'lost') NULL,
  notes VARCHAR(255) NULL,
  UNIQUE KEY uq_loans_transaction (transaction_id),   -- one handover per request (NULLs allowed)
  INDEX idx_loans_item (item_id, released_at),
  INDEX idx_loans_open (returned_at),
  CONSTRAINT chk_loan_quantity CHECK (quantity > 0),
  -- History is kept: an item or borrower with loans cannot be deleted (mark the item unavailable instead)
  CONSTRAINT fk_loans_item FOREIGN KEY (item_id)
    REFERENCES items (id) ON DELETE RESTRICT,
  CONSTRAINT fk_loans_borrower FOREIGN KEY (borrower_id)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_loans_transaction FOREIGN KEY (transaction_id)
    REFERENCES transactions (id) ON DELETE SET NULL,
  CONSTRAINT fk_loans_released_by FOREIGN KEY (released_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_loans_returned_by FOREIGN KEY (returned_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One budget per organization per school year (C18, C28). Spent and remaining are COMPUTED from
-- the published reports of that year, never stored.
CREATE TABLE annual_budgets (
  org_id INT UNSIGNED NOT NULL,
  school_year CHAR(9) NOT NULL,             -- e.g. '2026-2027'
  amount DECIMAL(12, 2) NOT NULL,          -- C69: the total of budget_items, kept in step by the model
  -- C69: a budget proposal. draft -> submitted (President) -> approved (SASO admin) or returned
  -- (SASO, with remarks) -> submitted again. Only an approved budget is shown publicly.
  status ENUM('draft', 'submitted', 'approved', 'returned') NOT NULL DEFAULT 'draft',
  saso_remarks VARCHAR(500) NULL,
  submitted_by INT UNSIGNED NULL,
  submitted_at DATETIME NULL,
  decided_by INT UNSIGNED NULL,
  decided_at DATETIME NULL,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (org_id, school_year),
  INDEX idx_annual_budget_status (status),
  CONSTRAINT chk_annual_budget_amount CHECK (amount >= 0),
  CONSTRAINT fk_annual_budget_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_annual_budget_editor FOREIGN KEY (updated_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_annual_budget_submitter FOREIGN KEY (submitted_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_annual_budget_decider FOREIGN KEY (decided_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- C69: one line of a budget proposal ("Student activities", 400000.00). The total is their sum.
CREATE TABLE budget_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,
  school_year CHAR(9) NOT NULL,
  item VARCHAR(150) NOT NULL,
  amount DECIMAL(12, 2) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_budget_items_budget (org_id, school_year),
  CONSTRAINT chk_budget_item_amount CHECK (amount > 0),
  CONSTRAINT fk_budget_items_budget FOREIGN KEY (org_id, school_year)
    REFERENCES annual_budgets (org_id, school_year) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A liquidation report. Its totals come from its expense and sales lines (computed in the SELECT).
CREATE TABLE financial_reports (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,            -- the organization this belongs to (C28)
  title VARCHAR(150) NOT NULL,
  school_year CHAR(9) NOT NULL,             -- counts toward this year's annual budget
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  notes TEXT NULL,
  -- saso_review (C30c): sent by the organization President, waiting for SASO's acknowledgement
  status ENUM('draft', 'pending', 'saso_review', 'published') NOT NULL DEFAULT 'draft',
  review_remarks VARCHAR(500) NULL,
  created_by INT UNSIGNED NOT NULL,
  reviewed_by INT UNSIGNED NULL,
  saso_endorsed_by INT UNSIGNED NULL,
  -- C69: the organization's Auditor checks a report waiting for the President. Cleared when it is
  -- submitted again (the figures may have changed).
  audited_by INT UNSIGNED NULL,
  audited_at DATETIME NULL,
  audit_remarks VARCHAR(500) NULL,
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_financial_status (status, published_at),
  INDEX idx_financial_year (school_year, status),
  INDEX idx_financial_org (org_id, status),
  CONSTRAINT fk_financial_reports_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT chk_financial_period CHECK (period_end >= period_start),
  CONSTRAINT fk_financial_author FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_financial_reviewer FOREIGN KEY (reviewed_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_financial_saso_endorser FOREIGN KEY (saso_endorsed_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_financial_auditor FOREIGN KEY (audited_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One receipt on a liquidation report (e.g. "Tissues, 0001283, 2026-08-04, LCC Supermarket, 58.00").
-- receipt_no is NULL for acknowledgement receipts, which have no number.
CREATE TABLE financial_report_expenses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  report_id INT UNSIGNED NOT NULL,
  item VARCHAR(60) NOT NULL,
  receipt_no VARCHAR(30) NULL,
  receipt_date DATE NOT NULL,
  particulars VARCHAR(150) NOT NULL,
  amount DECIMAL(10, 2) NOT NULL,
  INDEX idx_expenses_report (report_id, receipt_date),
  CONSTRAINT chk_expense_amount CHECK (amount > 0),
  CONSTRAINT fk_expenses_report FOREIGN KEY (report_id)
    REFERENCES financial_reports (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One product sold during the activity. Its total (quantity x unit price) is computed, not stored.
CREATE TABLE financial_report_sales (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  report_id INT UNSIGNED NOT NULL,
  product VARCHAR(100) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(10, 2) NOT NULL,
  INDEX idx_sales_report (report_id),
  CONSTRAINT chk_sale_numbers CHECK (quantity > 0 AND unit_price >= 0),
  CONSTRAINT fk_sales_report FOREIGN KEY (report_id)
    REFERENCES financial_reports (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- resolutions: Secretary submits, President publishes.
-- ---------------------------------------------------------------
CREATE TABLE resolutions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,            -- the organization this belongs to (C28)
  resolution_no VARCHAR(30) NOT NULL,
  title VARCHAR(255) NOT NULL,      -- official titles are long (up to about 220 characters)
  body TEXT NOT NULL,
  date_adopted DATE NOT NULL,
  photo_path VARCHAR(255) NULL,   -- pubmat shown on the Documents page (C17)
  pdf_path VARCHAR(255) NULL,     -- signed copy to preview or download (C17)
  status ENUM('draft', 'pending', 'published') NOT NULL DEFAULT 'draft',
  review_remarks VARCHAR(500) NULL,
  created_by INT UNSIGNED NOT NULL,
  reviewed_by INT UNSIGNED NULL,
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_resolutions_no (org_id, resolution_no),
  INDEX idx_resolutions_status (status, published_at),
  CONSTRAINT fk_resolutions_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_resolutions_author FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_resolutions_reviewer FOREIGN KEY (reviewed_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- documents: other SSC documents. Secretary submits, President publishes.
-- ---------------------------------------------------------------
CREATE TABLE documents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,            -- the organization this belongs to (C28)
  title VARCHAR(150) NOT NULL,
  doc_type ENUM('minutes', 'memorandum', 'letter', 'other') NOT NULL,
  body TEXT NOT NULL,
  -- C76: one attached file (PDF/JPG/PNG) in uploads-private/attachments; the name is chosen by the server
  attachment_file VARCHAR(64) NULL,
  attachment_type ENUM('pdf', 'jpg', 'png') NULL,
  attachment_label VARCHAR(150) NULL,     -- the original file name, cleaned, shown as the link text
  status ENUM('draft', 'pending', 'published') NOT NULL DEFAULT 'draft',
  review_remarks VARCHAR(500) NULL,
  created_by INT UNSIGNED NOT NULL,
  reviewed_by INT UNSIGNED NULL,
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_documents_status (status, published_at),
  INDEX idx_documents_org (org_id, status),
  CONSTRAINT fk_documents_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_documents_author FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_documents_reviewer FOREIGN KEY (reviewed_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- Office duty (C25): the weekly Officer of the Day (OOTD) schedule, the office code
-- and the office check-in log. Replaces biometrics / QR scanning (outside Weeks 2-9).
-- ---------------------------------------------------------------

-- Who is on duty on which weekday. day_of_week uses MySQL's DAYOFWEEK() numbering:
-- 1 = Sunday, 2 = Monday ... 7 = Saturday. A day may have more than one officer.
CREATE TABLE duty_schedule (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  day_of_week TINYINT UNSIGNED NOT NULL,
  start_time TIME NOT NULL,                  -- Time In more than 15 minutes after this is late
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_duty_user_day (user_id, day_of_week),   -- an officer is on a weekday at most once
  INDEX idx_duty_day (day_of_week),
  CONSTRAINT chk_duty_day CHECK (day_of_week BETWEEN 1 AND 7),
  CONSTRAINT fk_duty_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The one current office code (always one row, id = 1). Only visible at the
-- SSC office (printed, or inside a QR code). Regenerating it makes the old code stop working.
CREATE TABLE office_code (
  id TINYINT UNSIGNED PRIMARY KEY,
  code VARCHAR(10) NOT NULL,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_office_code_single_row CHECK (id = 1),
  CONSTRAINT fk_office_code_editor FOREIGN KEY (updated_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per Time In. time_out NULL = still in the office (today) or a missing time-out
-- (past date). Times are always set by the database clock (NOW(), CURDATE()), never by the form.
-- No UNIQUE on the date: an officer may visit more than once a day; the route checks for an
-- open log and for an existing duty log today instead.
CREATE TABLE office_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  log_type ENUM('duty', 'visit') NOT NULL,
  log_date DATE NOT NULL,
  time_in DATETIME NOT NULL,
  time_out DATETIME NULL,
  is_late TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_office_logs_user_date (user_id, log_date),
  INDEX idx_office_logs_date (log_date),
  -- Attendance history is kept: a user with office logs cannot be deleted
  CONSTRAINT fk_office_logs_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- accreditations (C30a): one application per organization per school year.
-- draft -> submitted -> under_review -> approved / rejected; under_review -> returned -> submitted.
-- The President uploads each document (C65); the checklist records which SASO accepted.
CREATE TABLE accreditations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,
  school_year CHAR(9) NOT NULL,
  status ENUM('draft', 'submitted', 'under_review', 'returned', 'approved', 'rejected') NOT NULL DEFAULT 'draft',
  org_remarks VARCHAR(1000) NULL,          -- what the organization tells SASO
  saso_remarks VARCHAR(500) NULL,          -- why SASO returned or rejected it
  submitted_by INT UNSIGNED NULL,
  submitted_at DATETIME NULL,
  reviewed_by INT UNSIGNED NULL,           -- the SASO moderator who checked it
  decided_by INT UNSIGNED NULL,            -- the SASO admin (approve / reject)
  decided_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_accreditations_org_year (org_id, school_year),
  INDEX idx_accreditations_status (status),
  CONSTRAINT fk_accreditations_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_accreditations_submitter FOREIGN KEY (submitted_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_accreditations_reviewer FOREIGN KEY (reviewed_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_accreditations_decider FOREIGN KEY (decided_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_accreditations_year CHECK (school_year REGEXP '^[0-9]{4}-[0-9]{4}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One checklist line of an application. item_key is allow-listed in accreditationModel.ITEMS.
-- C65: the President uploads the document (PDF, JPG or PNG) into the private folder
-- uploads-private/accreditation/ (never under public/). The SASO moderator ticks is_received
-- when the file is checked and accepted.
CREATE TABLE accreditation_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  accreditation_id INT UNSIGNED NOT NULL,
  item_key VARCHAR(40) NOT NULL,
  file_name VARCHAR(80) NULL,              -- server-chosen name inside uploads-private/accreditation/
  file_type ENUM('pdf', 'jpg', 'png') NULL,
  uploaded_by INT UNSIGNED NULL,
  uploaded_at DATETIME NULL,
  valid_until DATE NULL,                   -- optional expiry of the document; NULL = does not expire
  is_received TINYINT(1) NOT NULL DEFAULT 0,
  received_by INT UNSIGNED NULL,
  received_at DATETIME NULL,
  UNIQUE KEY uq_accreditation_items (accreditation_id, item_key),
  INDEX idx_accreditation_items_expiry (valid_until),
  CONSTRAINT fk_accreditation_items_uploader FOREIGN KEY (uploaded_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_accreditation_items_app FOREIGN KEY (accreditation_id)
    REFERENCES accreditations (id) ON DELETE CASCADE,
  CONSTRAINT fk_accreditation_items_receiver FOREIGN KEY (received_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- C67: warnings, violations and sanctions SASO records against an organization. Never public:
-- SASO staff see all, the organization's President sees their own. Never deleted, only lifted
-- (status 'lifted' with who, when and why) by the SASO admin.
CREATE TABLE org_violations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,
  kind ENUM('warning', 'violation', 'sanction') NOT NULL,
  title VARCHAR(150) NOT NULL,
  details VARCHAR(2000) NOT NULL,
  incident_date DATE NOT NULL,
  sanction_until DATE NULL,                -- optional end of a sanction
  status ENUM('open', 'lifted') NOT NULL DEFAULT 'open',
  recorded_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  lifted_by INT UNSIGNED NULL,
  lifted_at DATETIME NULL,
  lift_remarks VARCHAR(500) NULL,
  INDEX idx_org_violations_org (org_id, created_at),
  INDEX idx_org_violations_status (status, kind),
  CONSTRAINT fk_org_violations_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_org_violations_recorder FOREIGN KEY (recorded_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_org_violations_lifter FOREIGN KEY (lifted_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_org_violations_until CHECK (sanction_until IS NULL OR sanction_until >= incident_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- C65: the deadline SASO sets for each school year's accreditation. One row per school year.
CREATE TABLE accreditation_deadlines (
  school_year CHAR(9) PRIMARY KEY,
  due_date DATE NOT NULL,
  set_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_accreditation_deadlines_user FOREIGN KEY (set_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_accreditation_deadlines_year CHECK (school_year REGEXP '^[0-9]{4}-[0-9]{4}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- C65: every automatic reminder sent (deadline, expiring document). UNIQUE makes each one go out once,
-- even when two hourly runs overlap.
CREATE TABLE reminder_log (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kind VARCHAR(40) NOT NULL,               -- 'accreditation_deadline', 'document_expiry', C89c: 'proposal_filing', 'activity_report', 'safety_report', 'exam_blackout'
  ref VARCHAR(60) NOT NULL,                -- what it was about, e.g. '2026-2027:7' or '15:2027-01-31'
  user_id INT UNSIGNED NOT NULL,
  sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reminder_log (kind, ref, user_id),
  CONSTRAINT fk_reminder_log_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- Review history (C57): every approve, return, endorse or reject of a record, one row each,
-- so earlier remarks are kept (the record's own review_remarks column holds only the latest).
-- item_id points into the table named by item_type, so it has no FOREIGN KEY; org_id does,
-- and every read has "AND org_id = ?", so one organization never sees another's trail.
CREATE TABLE review_history (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_type ENUM('announcement', 'event', 'financial_report', 'resolution', 'document', 'accreditation') NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  org_id INT UNSIGNED NOT NULL,
  reviewer_id INT UNSIGNED NULL,           -- NULL only if the account is later deleted
  stage ENUM('organization', 'saso') NOT NULL,   -- who decided: the organization's reviewer or SASO
  action ENUM('approved', 'returned', 'endorsed', 'rejected', 'verified') NOT NULL,   -- verified: a co-host (C61)
  remarks VARCHAR(500) NULL,               -- required for returned and rejected
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_review_history_item (item_type, item_id, created_at),
  CONSTRAINT fk_review_history_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_review_history_reviewer FOREIGN KEY (reviewer_id)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- audit_log (C32, W12): who did what, and when. Never passwords, session ids or form bodies.
-- The app only adds rows; it never changes or deletes them.
CREATE TABLE audit_log (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id INT UNSIGNED NULL,              -- NULL = not logged in (e.g. a failed login)
  action VARCHAR(60) NOT NULL,             -- e.g. 'saso.event.approve', 'account.lock'
  target_type VARCHAR(40) NULL,
  target_id INT UNSIGNED NULL,
  org_id INT UNSIGNED NULL,
  details VARCHAR(255) NULL,
  ip VARCHAR(45) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_created (created_at),
  INDEX idx_audit_action (action, created_at),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_audit_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- sessions (C39, W16): login sessions, so a restart or redeploy does not log everyone out.
-- Written only by sessionStore.js. data holds the session as JSON (user id, flash message,
-- CSRF token) - never a password. expires is a Unix time in seconds; old rows are deleted hourly.
CREATE TABLE sessions (
  session_id VARCHAR(128) NOT NULL PRIMARY KEY,
  expires BIGINT UNSIGNED NOT NULL,   -- milliseconds since 1970 (Date.now()), models/sessionModel.js
  data MEDIUMTEXT NOT NULL,
  INDEX idx_sessions_expires (expires)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- notifications (FR-NOT-01/02, F1): the in-app inbox. One row per message to one user.
-- Rows are written by notify.js when something happens to the user's own submission or request.
-- message is short text built by the app (never another user's private data); link is a local path.
-- ---------------------------------------------------------------
-- user_devices (C92): the browsers a person signed in with, for the "new sign-in" alert and the list on
-- My profile. The browser keeps a random id in a cookie; only its SHA-256 HASH is stored here, with a
-- short label such as "Chrome on Windows". No IP address, no full user-agent string.
-- ---------------------------------------------------------------
CREATE TABLE user_devices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  device_hash CHAR(64) NOT NULL,
  label VARCHAR(60) NOT NULL,
  first_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_devices (user_id, device_hash),
  CONSTRAINT fk_user_devices_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  message VARCHAR(255) NOT NULL,
  link VARCHAR(255) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notifications_user (user_id, is_read, created_at),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- password_resets (FR-ACC-02, F2): one row per "forgot password" e-mail. Only the SHA-256 HASH of
-- the link's random code is stored, so the table cannot be used to reset anyone's password.
-- A code works once (used_at) and only until expires_at (30 minutes).
CREATE TABLE password_resets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_password_resets_token (token_hash),
  INDEX idx_password_resets_user (user_id),
  CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- event_attendance (FR-ATT-01, F2): who was at an event. A registered student records it once
-- with the code the officers show at the venue. UNIQUE refuses a second record.
CREATE TABLE event_attendance (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_attendance (event_id, user_id),
  INDEX idx_attendance_user (user_id),
  CONSTRAINT fk_attendance_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- event_evaluations (FR-EVL-01/02, F2): one evaluation per attendee per completed event.
-- user_id is kept ONLY so each person evaluates once (UNIQUE); results never show who wrote what.
CREATE TABLE event_evaluations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  rating_content TINYINT UNSIGNED NOT NULL,       -- "The activity was useful"
  rating_organization TINYINT UNSIGNED NOT NULL,  -- "It was well organized"
  rating_venue TINYINT UNSIGNED NOT NULL,         -- "The venue and time were suitable"
  comment VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_evaluation (event_id, user_id),
  CONSTRAINT fk_evaluation_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_evaluation_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT chk_evaluation_ratings CHECK (
    rating_content BETWEEN 1 AND 5 AND rating_organization BETWEEN 1 AND 5 AND rating_venue BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- memos (FR-MEM-01/02, F2): SASO's notices to organizations. memo_recipients has one row per
-- addressed organization; its President acknowledges it once (acknowledged_at).
CREATE TABLE memos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  -- C76: one attached file (PDF/JPG/PNG) in uploads-private/attachments; the name is chosen by the server
  attachment_file VARCHAR(64) NULL,
  attachment_type ENUM('pdf', 'jpg', 'png') NULL,
  attachment_label VARCHAR(150) NULL,     -- the original file name, cleaned, shown as the link text
  created_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_memos_created (created_at),
  CONSTRAINT fk_memos_author FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE memo_recipients (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  memo_id INT UNSIGNED NOT NULL,
  org_id INT UNSIGNED NOT NULL,
  acknowledged_by INT UNSIGNED NULL,
  acknowledged_at DATETIME NULL,
  UNIQUE KEY uq_memo_recipient (memo_id, org_id),
  INDEX idx_memo_recipients_org (org_id, acknowledged_at),
  CONSTRAINT fk_memo_recipients_memo FOREIGN KEY (memo_id)
    REFERENCES memos (id) ON DELETE CASCADE,
  CONSTRAINT fk_memo_recipients_org FOREIGN KEY (org_id)
    REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_memo_recipients_ack FOREIGN KEY (acknowledged_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- org_notes (FR-NTE-01, F3): SASO's internal notes about an organization (e.g. a warning).
-- Only SASO roles can read or add them. Notes are kept: never edited or deleted.
CREATE TABLE org_notes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,
  body VARCHAR(2000) NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_org_notes_org (org_id, created_at),
  CONSTRAINT fk_org_notes_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_org_notes_author FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- saso_forms (FR-FRM-01, F3): blank forms SASO publishes for organizations (PDF files).
-- file_path is chosen by the server (C13); a retired form stays but is no longer listed.
CREATE TABLE saso_forms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(150) NOT NULL,
  description VARCHAR(500) NULL,
  file_path VARCHAR(255) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  uploaded_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_saso_forms_uploader FOREIGN KEY (uploaded_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- membership_dues (FR-DUE-01, F3): who paid their organization's dues for a school year, and how
-- much. A record only: no online payment (Won't list). One row per member per year (UNIQUE).
CREATE TABLE membership_dues (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  school_year CHAR(9) NOT NULL,
  amount DECIMAL(10, 2) NOT NULL,
  paid_on DATE NOT NULL,
  recorded_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dues (org_id, user_id, school_year),
  CONSTRAINT fk_dues_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_dues_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_dues_recorder FOREIGN KEY (recorded_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT chk_dues_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- closed_school_years (FR-ARC-01, F3): the SASO head closes a finished school year. Its
-- accreditations, financial reports and dues then become read-only and appear in the archive.
CREATE TABLE closed_school_years (
  school_year CHAR(9) NOT NULL PRIMARY KEY,
  closed_by INT UNSIGNED NOT NULL,
  closed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_closed_years_user FOREIGN KEY (closed_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT chk_closed_year CHECK (school_year REGEXP '^[0-9]{4}-[0-9]{4}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- event_documents (C86, Student Handbook ch. 6 and Appendix IV): the signed papers an activity proposal
-- needs (Permission to Conduct, proposal, budget, participants, program, house rules, responsibility slip,
-- CMO 63 form, syllabus, medical clearance). The list depends on events.activity_type
-- (models/eventDocumentModel.js). One file per document; a new upload replaces it.
-- ---------------------------------------------------------------
CREATE TABLE event_documents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  doc_key VARCHAR(30) NOT NULL,            -- allow-listed in eventDocumentModel.DOCUMENTS
  file_name VARCHAR(64) NOT NULL,          -- server-chosen, in uploads-private/event-docs
  file_type ENUM('pdf', 'jpg', 'png') NOT NULL,
  uploaded_by INT UNSIGNED NULL,
  uploaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_event_documents (event_id, doc_key),
  CONSTRAINT fk_event_documents_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_event_documents_user FOREIGN KEY (uploaded_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- exam_periods (C86, Student Handbook ch. 6, 3b): major examinations entered by SASO. No activity may
-- be held during an exam period or in the week before it.
-- ---------------------------------------------------------------
CREATE TABLE exam_periods (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  label VARCHAR(60) NOT NULL,              -- e.g. 'First semester midterms'
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_exam_periods_dates (start_date, end_date),
  CONSTRAINT chk_exam_periods_dates CHECK (end_date >= start_date),
  CONSTRAINT fk_exam_periods_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- school_year_setting (C81): the school year the SASO head has started. One row (id = 1), or none:
-- with no row the school year changes by itself on June 1 (schoolYearOf in orgMemberModel).
-- ---------------------------------------------------------------
CREATE TABLE school_year_setting (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  school_year CHAR(9) NOT NULL,
  started_by INT UNSIGNED NULL,
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_school_year_setting_one CHECK (id = 1),
  CONSTRAINT chk_school_year_setting_year CHECK (school_year REGEXP '^[0-9]{4}-[0-9]{4}$'),
  CONSTRAINT fk_school_year_setting_user FOREIGN KEY (started_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- event_waitlist (C47): students waiting for a spot at a full event, first come first served.
-- When a registered student cancels, the first one waiting is registered automatically.
-- UNIQUE: once per event. CASCADE like event_registrations (the list means nothing without the event).
-- ---------------------------------------------------------------
CREATE TABLE event_waitlist (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_waitlist (event_id, user_id),
  INDEX idx_waitlist_user (user_id),
  CONSTRAINT fk_waitlist_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_waitlist_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- president_nominations (C51): the outgoing President names a successor (an active member);
-- the SASO head approves (the nominee becomes President, as in FR-OR-06) or rejects with remarks.
-- The President can withdraw while it is pending. Only one pending nomination per organization
-- (checked by the INSERT ... WHERE NOT EXISTS in the model). Kept as a record: never deleted.
-- ---------------------------------------------------------------
CREATE TABLE president_nominations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,
  school_year CHAR(9) NOT NULL,
  nominee_id INT UNSIGNED NOT NULL,
  nominated_by INT UNSIGNED NOT NULL,
  reason VARCHAR(500) NULL,
  status ENUM('pending', 'approved', 'rejected', 'withdrawn') NOT NULL DEFAULT 'pending',
  remarks VARCHAR(500) NULL,
  decided_by INT UNSIGNED NULL,
  decided_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_nominations_status (status),
  CONSTRAINT fk_nominations_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_nominations_nominee FOREIGN KEY (nominee_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_nominations_by FOREIGN KEY (nominated_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_nominations_decider FOREIGN KEY (decided_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- participant_documents (C87, Student Handbook ch. 6, 3f and Appendix IV): what each student hands in
-- before registering for an off-campus, overnight, outreach or field-trip activity: the parent's signed
-- permit and a medical certificate (C87b). event_id set = for that activity only; event_id NULL = a
-- semestral one covering every activity of that term.
-- ---------------------------------------------------------------
CREATE TABLE participant_documents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  doc_kind ENUM('parent_permit', 'medical_certificate') NOT NULL,
  event_id INT UNSIGNED NULL,
  school_year CHAR(9) NOT NULL,            -- e.g. 2026-2027, the term of the activity
  semester ENUM('first', 'second', 'summer') NOT NULL,
  file_name VARCHAR(64) NOT NULL,          -- server-chosen, in uploads-private/participant-docs
  file_type ENUM('pdf', 'jpg', 'png') NOT NULL,
  uploaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_participant_documents_term (user_id, doc_kind, school_year, semester),
  CONSTRAINT fk_participant_documents_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_participant_documents_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- event_safety_reports (C89a, Student Handbook ch. 6: the organization and its adviser answer for the
-- students' safety): after an off-campus, overnight, outreach or field-trip activity the President
-- files one report: no incident, or what happened and what was done. Final once filed.
-- ---------------------------------------------------------------
CREATE TABLE event_safety_reports (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  outcome ENUM('no_incident', 'incident') NOT NULL,
  details TEXT NULL,                       -- required when outcome = 'incident'
  actions_taken TEXT NULL,                 -- required when outcome = 'incident'
  filed_by INT UNSIGNED NULL,
  filed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_event_safety_reports (event_id),
  CONSTRAINT fk_event_safety_reports_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_event_safety_reports_user FOREIGN KEY (filed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- dagi_faqs (C90): what DAGI, the help assistant, knows. SASO staff write every entry; DAGI matches the
-- words of a question against question + keywords and shows the staff-written answer.
--   kind 'faq' = a short answer; 'tutorial' = numbered steps (one step per line).
-- ---------------------------------------------------------------
CREATE TABLE dagi_faqs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kind ENUM('faq', 'tutorial') NOT NULL DEFAULT 'faq',
  question VARCHAR(200) NOT NULL,
  answer TEXT NOT NULL,
  keywords VARCHAR(300) NOT NULL DEFAULT '',   -- extra words that should find this entry, comma-separated
  link VARCHAR(200) NULL,                      -- a page of this system to open, e.g. /organizations
  parent_id INT UNSIGNED NULL,                 -- C113: a follow-up of this entry (offered after its answer)
  updated_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_dagi_faqs_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_dagi_faqs_parent FOREIGN KEY (parent_id) REFERENCES dagi_faqs (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- dagi_questions (C90): questions DAGI could not answer, passed to SASO staff (login required).
-- ---------------------------------------------------------------
CREATE TABLE dagi_questions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  question VARCHAR(500) NOT NULL,
  status ENUM('open', 'answered') NOT NULL DEFAULT 'open',
  reply TEXT NULL,
  answered_by INT UNSIGNED NULL,
  answered_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_dagi_questions_status (status, created_at),
  INDEX idx_dagi_questions_user (user_id),
  CONSTRAINT fk_dagi_questions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_dagi_questions_staff FOREIGN KEY (answered_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- elections (C93): an organization elects NEXT school year's officers near the end of this one.
-- C93d: the SASO head creates it (draft, seen by nobody else), hands it to the council
-- (handed_over_at) so the President or Secretary enters the candidates, publishes it (open), members
-- vote between the two dates, and the SASO head proclaims the winners (proclaimed). The winners are saved as officers of
-- term_year (C81), so they take office only when SASO starts that school year, after graduation.
-- ---------------------------------------------------------------
CREATE TABLE elections (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,
  school_year CHAR(9) NOT NULL,            -- the year it is held in: its active members vote
  term_year CHAR(9) NOT NULL,              -- the year the winners serve (the next one)
  voting_starts DATE NOT NULL,
  voting_ends DATE NOT NULL,
  status ENUM('draft', 'open', 'proclaimed') NOT NULL DEFAULT 'draft',
  created_by INT UNSIGNED NOT NULL,
  handed_over_at DATETIME NULL,           -- C93d: when the SASO head let the council enter candidates
  certified_by INT UNSIGNED NULL,         -- the COMELEC member who certified the count
  certified_at DATETIME NULL,
  proclaimed_by INT UNSIGNED NULL,
  proclaimed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_elections_term (org_id, term_year),   -- one election per organization per term
  INDEX idx_elections_status (status, voting_ends),
  CONSTRAINT chk_elections_dates CHECK (voting_ends >= voting_starts),
  CONSTRAINT fk_elections_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_elections_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_elections_certifier FOREIGN KEY (certified_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_elections_proclaimer FOREIGN KEY (proclaimed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- election_candidates (C93): one row per candidate. votes is only a COUNT: the ballot itself is never
-- stored, so nobody (not even with database access) can see who voted for whom (secret ballot).
CREATE TABLE election_candidates (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  election_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  position ENUM('president', 'vp_internal', 'pro', 'treasurer', 'secretary', 'property_custodian', 'auditor') NOT NULL,
  platform VARCHAR(300) NULL,              -- a short statement shown on the ballot
  photo_path VARCHAR(255) NULL,            -- C93c: photo on the ballot so members recognize the candidate
  votes INT UNSIGNED NOT NULL DEFAULT 0,
  is_winner TINYINT(1) NOT NULL DEFAULT 0, -- set when SASO proclaims
  UNIQUE KEY uq_election_candidates (election_id, user_id),   -- one position per candidate
  INDEX idx_election_candidates_position (election_id, position),
  CONSTRAINT fk_election_candidates_election FOREIGN KEY (election_id) REFERENCES elections (id) ON DELETE CASCADE,
  CONSTRAINT fk_election_candidates_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- election_voters (C93): WHO voted (for the turnout and to refuse a second ballot), never for whom.
-- The primary key is the final check against voting twice.
CREATE TABLE election_voters (
  election_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  voted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (election_id, user_id),
  CONSTRAINT fk_election_voters_election FOREIGN KEY (election_id) REFERENCES elections (id) ON DELETE CASCADE,
  CONSTRAINT fk_election_voters_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- election_comelec (C93a): the 3 COMELEC members the SASO head names for one election: active members
-- of that organization who are not candidates. They watch the turnout and certify the count.
CREATE TABLE election_comelec (
  election_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  appointed_by INT UNSIGNED NULL,
  appointed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (election_id, user_id),
  CONSTRAINT fk_election_comelec_election FOREIGN KEY (election_id) REFERENCES elections (id) ON DELETE CASCADE,
  CONSTRAINT fk_election_comelec_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_election_comelec_saso FOREIGN KEY (appointed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- site_notice (C101): one short notice the superadmin shows on top of every page until it ends
-- (e.g. "Maintenance on Saturday, 8 to 10 PM"). One row (id = 1) or none.
-- ---------------------------------------------------------------
CREATE TABLE site_notice (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  message VARCHAR(200) NOT NULL,
  level ENUM('info', 'warning') NOT NULL DEFAULT 'info',
  ends_at DATETIME NOT NULL,
  set_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_site_notice_one CHECK (id = 1),
  CONSTRAINT fk_site_notice_user FOREIGN KEY (set_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- org_invitations (C105): nobody asks to join or to be an officer any more. SASO (a President) or an
-- organization's President (members and officers) INVITES a student; the student accepts or declines from a
-- notification. Accepting writes the org_members row (one transaction). One open invitation per student, organization
-- and school year is checked by the route inside a transaction (open_key below makes it a database rule too).
-- ---------------------------------------------------------------
CREATE TABLE org_invitations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  org_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,             -- the student invited
  school_year CHAR(9) NOT NULL,
  position ENUM('member', 'president', 'vp_internal', 'pro', 'treasurer', 'secretary', 'property_custodian', 'auditor') NOT NULL,
  invited_by INT UNSIGNED NOT NULL,
  from_saso TINYINT(1) NOT NULL DEFAULT 0,   -- 1 = sent by SASO, 0 = by the organization's President
  status ENUM('pending', 'accepted', 'declined', 'cancelled') NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at DATETIME NULL,
  -- 1 while pending, NULL after: UNIQUE allows many NULLs, so only ONE pending invitation per org, student and year
  open_key TINYINT AS (IF(status = 'pending', 1, NULL)) STORED,
  UNIQUE KEY uq_org_invitations_open (org_id, user_id, school_year, open_key),
  INDEX idx_org_invitations_user (user_id, status),
  CONSTRAINT chk_org_invitations_year CHECK (school_year REGEXP '^[0-9]{4}-[0-9]{4}$'),
  CONSTRAINT fk_org_invitations_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT,
  CONSTRAINT fk_org_invitations_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_org_invitations_by FOREIGN KEY (invited_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------
-- C112, C113: uploads that logged-in users reported. A file reported by 3 different people is HELD: the server
-- does not send it (middleware/heldUploads.js) until the superadmin releases or deletes it. file_key is the
-- file's address: '/uploads/<folder>/<name>'.
-- ---------------------------------------------------------------
CREATE TABLE upload_flags (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  file_key VARCHAR(255) NOT NULL,
  uploaded_by INT UNSIGNED NULL,                 -- who uploaded it (when known)
  reason VARCHAR(255) NULL,                      -- the first report's reason
  report_count INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('reported', 'held', 'released', 'removed') NOT NULL,
  reviewed_by INT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_upload_flags_file (file_key),
  INDEX idx_upload_flags_status (status),
  CONSTRAINT fk_upload_flags_uploader FOREIGN KEY (uploaded_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_upload_flags_reviewer FOREIGN KEY (reviewed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One report per person per file (C112), so one person cannot hide a file by reporting it again and again
CREATE TABLE upload_reports (
  flag_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  reason ENUM('sexual', 'violent', 'hateful', 'other') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (flag_id, user_id),
  CONSTRAINT fk_upload_reports_flag FOREIGN KEY (flag_id) REFERENCES upload_flags (id) ON DELETE CASCADE,
  CONSTRAINT fk_upload_reports_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

