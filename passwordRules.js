// Password rules (C92, item 5), used by every form that sets a password: register, reset, change
// password and new office accounts. Returns a list of problems (empty = the password is fine).
// The password itself is never logged or sent back to the form.

// Passwords people choose most often (well-known public lists), plus local ones. Compared in lower case
// after the digits and symbols at the end are removed, so "Password123!" counts as "password".
const COMMON = new Set(`
password passw0rd passwd pass1234 password1 qwerty qwertyuiop qwerty123 asdfgh asdfghjk asdfghjkl zxcvbnm
abc123 abcd1234 abcdefg abcdefgh iloveyou iloveu princess sunshine starwars football baseball basketball
monkey dragon master shadow letmein welcome login admin administrator trustno1 superman batman michael
jennifer jessica charlie daniel thomas hello freedom whatever computer internet secret changeme default
cookie chocolate summer winter spring autumn flower angel angels lovely loveme mylove babygirl
qazwsx qweasd 1q2w3e4r 1qaz2wsx zaq12wsx q1w2e3r4 aa123456 a1b2c3d4 test tester testing guest user
student students teacher school college campus university classroom
cspc cspcstudent cspc2026 cspc2027 camarines camarinessur nabua polytechnic ssc saso dagitab dagi
mahalkita mahal iloveyou2 pilipinas philippines manila bicol naga jesus godisgood blessed
`.split(/\s+/).filter(Boolean));

// "Password123!" -> "password"; "12345678" -> "" (only digits)
function core(password) {
  return password.toLowerCase().replace(/[^a-z]+$/, '').replace(/^[^a-z]+/, '');
}

// who: { email, studentNo } of the person, when known (to refuse their own e-mail name or student number)
function passwordProblems(password, who = {}) {
  const problems = [];
  // bcrypt only uses the first 72 bytes, so longer passwords are refused
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    problems.push('The password must be 8 to 72 characters.');
    return problems;
  }
  const lower = password.toLowerCase();
  const base = core(password);
  if (COMMON.has(base) || COMMON.has(lower) || /^\d+$/.test(password) || /^(.)\1+$/.test(password)
    || /^(0123456789|1234567890|9876543210|abcdefghij|qwertyuiop)/.test(lower)) {
    problems.push('That password is too common or too easy to guess. Try three or four unrelated words.');
  }
  const emailName = String(who.email || '').toLowerCase().split('@')[0];
  if (emailName.length >= 4 && lower.includes(emailName)) {
    problems.push('The password must not contain your e-mail name.');
  }
  const studentNo = String(who.studentNo || '').toLowerCase();
  if (studentNo.length >= 4 && lower.includes(studentNo)) {
    problems.push('The password must not contain your student number.');
  }
  return problems;
}

module.exports = { passwordProblems, COMMON };
