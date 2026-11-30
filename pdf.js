// A certificate of participation as a PDF file (FR-PDF-01, C44), written by hand: no package.
// A PDF is mostly text. This one has six objects: the catalog, the page list, one page, the page's
// drawing instructions, and two of the 14 standard fonts every PDF reader has (Helvetica, Helvetica-Bold),
// so nothing is embedded. Only certificate text built by the app (names, titles) is written into it.

// Widths of the Helvetica characters from space (32) to ~ (126), in 1/1000 of the font size
// (Adobe's published font metrics). Used to centre each line.
const WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
];

// To the font's 1-byte encoding (WinAnsi): ASCII and accented letters such as ñ é stay;
// curly quotes become straight ones; anything else becomes '?'
function toWinAnsi(text) {
  return Array.from(String(text).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-'))
    .map((ch) => {
      const code = ch.codePointAt(0);
      return (code >= 32 && code <= 126) || (code >= 160 && code <= 255) ? ch : '?';
    })
    .join('');
}

// Width of a line in points (bold is a little wider: an approximation that is close enough to centre)
function lineWidth(text, size, bold) {
  let units = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    units += code >= 32 && code <= 126 ? WIDTHS[code - 32] : 556;
  }
  return (units / 1000) * size * (bold ? 1.06 : 1);
}

// Inside a PDF string, \ ( and ) must be escaped
const escape = (text) => text.replace(/[\\()]/g, (c) => `\\${c}`);

const PAGE_W = 842;   // A4 landscape, in points (1/72 inch)
const PAGE_H = 595;

function certificatePdf(c, formatDate) {
  // [text, size, bold, y from the bottom, grey?]
  const lines = [
    [c.org_name.toUpperCase(), 14, true, 500, false],
    ['Camarines Sur Polytechnic Colleges', 11, false, 480, true],
    ['Certificate of Participation', 30, true, 420, false],
    ['This certifies that', 13, false, 370, true],
    [`${c.first_name} ${c.last_name}`, 26, true, 330, false],
    ['took part in', 13, false, 290, true],
    [c.title, 18, true, 255, false],
    [`held on ${formatDate(c.event_date)}${c.venue ? ` at ${c.venue}` : ''}.`, 13, false, 220, true],
    [`Certificate no. ${c.org_acronym}-${c.event_id}`, 10, false, 120, true]
  ];
  return centredLinesPdf(lines);
}

// The activity permit (C60): the same one-page layout, with the permit's own lines.
// p comes from eventModel.findForPermit; formatDate / formatTime are the app's helpers.
function permitPdf(p, formatDate, formatTime, roleLabels = {}) {
  const hosts = p.org_name;
  const when = `${formatDate(p.event_date)}, ${formatTime(p.start_time)}${p.end_time ? ` to ${formatTime(p.end_time)}` : ''}`;
  const lines = [
    ['Student Affairs and Services Office', 14, true, 520, false],
    ['Camarines Sur Polytechnic Colleges', 11, false, 500, true],
    ['Activity Permit', 30, true, 445, false],
    [`Permit no. ${p.permit_no}`, 15, true, 410, false],
    ['This permits', 13, false, 375, true],
    [hosts, 20, true, 348, false],
    [p.partner_label ? `with ${p.partner_label} (verified by SASO)` : '', 12, false, 328, true],
    ['to hold the activity', 13, false, 302, true],
    [p.title, 18, true, 272, false],
    [`on ${when}`, 13, false, 245, true],
    [`at ${p.venue || 'a venue to be announced'}.`, 13, false, 225, true],
    [p.permit_conditions ? `Conditions: ${p.permit_conditions}` : '', 11, false, 195, false],
    ['Valid only for the activity, date and venue stated above.', 11, true, 170, false],
    [`Approved on ${formatDate(p.published_at)} by ${p.approver_name || 'the SASO office'}${p.approver_role ? `, ${roleLabels[p.approver_role] || p.approver_role}` : ''}.`, 11, false, 145, true]
  ].filter(([text]) => text !== '');
  if (p.status === 'cancelled') lines.push(['CANCELLED: this permit is no longer valid.', 16, true, 110, false]);
  return centredLinesPdf(lines);
}

// One A4 landscape page with a gold double border and centred lines of text
function centredLinesPdf(lines) {
  const drawing = [
    // A gold double border
    '0.72 0.53 0.04 RG', '3 w', `30 30 ${PAGE_W - 60} ${PAGE_H - 60} re S`, '1 w', `40 40 ${PAGE_W - 80} ${PAGE_H - 80} re S`
  ];
  for (const [raw, size, bold, y, grey] of lines) {
    const text = toWinAnsi(raw);
    const x = Math.max(50, (PAGE_W - lineWidth(text, size, bold)) / 2);
    drawing.push(grey ? '0.3 0.33 0.4 rg' : '0.04 0.18 0.35 rg');
    drawing.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(1)} ${y} Td (${escape(text)}) Tj ET`);
  }
  return pdfFile(drawing.join('\n'));
}

// Wraps one page's drawing instructions into a complete PDF file (shared by every PDF here)
function pdfFile(stream) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>`,
    `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  ];
  // The file, and the byte position of every object (the "xref" table at the end lists them)
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

// A one-page table (C70): a title, a subtitle, a header row and the rows, left-aligned in
// columns. columns = [[header, x], ...]; each row is an array of cell texts in the same order.
// A cell longer than its column is cut with "..."; rows that do not fit are left out with a note.
function tablePdf(title, subtitle, columns, rows, footnote = '') {
  const drawing = ['0.72 0.53 0.04 RG', '1 w', `40 ${PAGE_H - 92} m ${PAGE_W - 40} ${PAGE_H - 92} l S`];
  const text = (raw, x, y, size, bold, grey) => {
    drawing.push(grey ? '0.3 0.33 0.4 rg' : '0.04 0.18 0.35 rg');
    drawing.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${escape(toWinAnsi(raw))}) Tj ET`);
  };
  // Cuts a cell so it ends before the next column starts
  const fit = (raw, width, size, bold) => {
    let t = toWinAnsi(String(raw ?? ''));
    if (lineWidth(t, size, bold) <= width) return t;
    while (t.length > 1 && lineWidth(`${t}...`, size, bold) > width) t = t.slice(0, -1);
    return `${t}...`;
  };
  const widthOf = (i) => (i + 1 < columns.length ? columns[i + 1][1] : PAGE_W - 40) - columns[i][1] - 6;
  text(title, 40, PAGE_H - 60, 18, true, false);
  text(subtitle, 40, PAGE_H - 80, 10, false, true);
  const maxRows = 24;
  let y = PAGE_H - 115;
  columns.forEach(([header, x], i) => text(fit(header, widthOf(i), 9, true), x, y, 9, true, false));
  rows.slice(0, maxRows).forEach((row) => {
    y -= 18;
    columns.forEach(([, x], i) => text(fit(row[i], widthOf(i), 9, false), x, y, 9, false, false));
  });
  if (rows.length > maxRows) text(`${rows.length - maxRows} more rows are in the CSV file.`, 40, y - 22, 9, false, true);
  if (footnote) text(footnote, 40, 40, 8, false, true);
  return pdfFile(drawing.join('\n'));
}

module.exports = { certificatePdf, permitPdf, tablePdf, toWinAnsi };
