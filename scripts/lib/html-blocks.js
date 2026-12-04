// The real <script> and <style> elements of an HTML file, found the way a browser's HTML parser finds them: in order,
// outside <!-- comments -->; a script ends at the first </script>, a style at the first </style> — text that merely
// looks like a tag inside a script's strings ('<style>…', '<script …') is not one. Returns
// [{ kind: 'script' | 'style', tagAt, start, end, open }] where [start, end) is the element's text and `open` its tag.
'use strict';
module.exports = function htmlBlocks(src) {
  const out = [], lower = src.toLowerCase();
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) break;
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); i = e < 0 ? src.length : e + 3; continue; }
    const m = /^<(script|style)\b[^>]*>/i.exec(src.slice(lt, lt + 400));
    if (!m) { i = lt + 1; continue; }
    const kind = m[1].toLowerCase(), start = lt + m[0].length, close = lower.indexOf('</' + kind, start);
    out.push({ kind, tagAt: lt, start, end: close < 0 ? src.length : close, open: m[0] });
    i = close < 0 ? src.length : lower.indexOf('>', close) + 1;
  }
  return out;
};
