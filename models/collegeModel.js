// CSPC colleges and their programs (C75). Used for a student's department and program, and for an
// organization's college: an organization tied to a college takes only that college's students.
//
// A fixed list (no table): it changes about once a year and only with a code change the team reviews.
// CCS and CTHBM programs come from their 2026 Constitutions and By-Laws (C71); the team confirmed the
// other colleges' programs (C75).
const COLLEGES = [
  { code: 'CCS', name: 'College of Computer Studies', programs: [
    ['BSIT', 'BS Information Technology'], ['BSCS', 'BS Computer Science'],
    ['BSIS', 'BS Information Systems'], ['BLIS', 'Bachelor of Library and Information Science']
  ] },
  { code: 'CTHBM', name: 'College of Tourism, Hospitality, and Business Management', programs: [
    ['BSHM', 'BS Hospitality Management'], ['BSTM', 'BS Tourism Management'],
    ['BSEntrep', 'BS Entrepreneurship'], ['BSOA', 'BS Office Administration'],
    ['BSBA-FM', 'BS Business Administration, Financial Management']
  ] },
  { code: 'CEA', name: 'College of Engineering and Architecture', programs: [
    ['BSCE', 'BS Civil Engineering'], ['BSEE', 'BS Electrical Engineering'],
    ['BSME', 'BS Mechanical Engineering'], ['BSECE', 'BS Electronics Engineering'],
    ['BSArch', 'BS Architecture']
  ] },
  { code: 'CAS', name: 'College of Arts and Sciences', programs: [
    ['BSMath', 'BS Mathematics'], ['ABEL', 'AB English Language'], ['BSDevCom', 'BS Development Communication']
  ] },
  { code: 'CHS', name: 'College of Health Sciences', programs: [
    ['BSN', 'BS Nursing'], ['BSM', 'BS Midwifery']
  ] },
  { code: 'CTDE', name: 'College of Technological and Developmental Education', programs: [
    ['BTVTEd', 'Bachelor of Technical-Vocational Teacher Education'], ['BPEd', 'Bachelor of Physical Education']
  ] }
];

const YEAR_LEVELS = [1, 2, 3, 4, 5];
// A section is a short code such as "A", "3B" or "BSIT-3A"
const SECTION_PATTERN = /^[A-Za-z0-9-]{1,10}$/;

function findCollege(code) {
  return COLLEGES.find((c) => c.code === code) || null;
}

// Allow-lists: the program must belong to the chosen college
function isCollege(code) {
  return Boolean(findCollege(code));
}
function isProgram(collegeCode, programCode) {
  const college = findCollege(collegeCode);
  return Boolean(college && college.programs.some(([code]) => code === programCode));
}

function collegeName(code) {
  const college = findCollege(code);
  return college ? college.name : null;
}
function programName(collegeCode, programCode) {
  const college = findCollege(collegeCode);
  const program = college ? college.programs.find(([code]) => code === programCode) : null;
  return program ? program[1] : null;
}

// Checks the four academic fields of a form. Returns a list of error messages (empty = valid).
function validateAcademic(old) {
  const errors = [];
  if (!isCollege(old.college)) errors.push('Choose your department (college).');
  else if (!isProgram(old.college, old.program)) errors.push('Choose a program of your department.');
  if (!YEAR_LEVELS.includes(Number(old.yearLevel))) errors.push('Choose your year level.');
  if (!SECTION_PATTERN.test(old.section)) errors.push('Section is required (up to 10 letters, numbers or hyphens, e.g. 3A).');
  return errors;
}

// The rule (C75): an organization tied to a college takes only students of that college.
// Returns null when the student may join, otherwise the message to show.
function joinRefusal(org, user) {
  if (!org.college) return null;
  if (!user.college) return `${org.acronym} takes only ${org.college} students. Set your department in Settings first.`;
  if (user.college !== org.college) return `${org.acronym} takes only students of the ${collegeName(org.college)}.`;
  return null;
}

module.exports = {
  COLLEGES, YEAR_LEVELS, SECTION_PATTERN,
  findCollege, isCollege, isProgram, collegeName, programName, validateAcademic, joinRefusal
};
