#!/usr/bin/env node
// Type check for the JavaScript inside index.html — TypeScript in check-only mode. Nothing is built or changed: the
// app is still the one index.html that is deployed as it is.
//
//   cd scripts && node typecheck.js [path/to/index.html]
//   TS_MODULE=/path/to/node_modules/typescript  → which TypeScript to use (default: require('typescript'))
//
// Only the parts marked in index.html are checked (strict mode), so it can be added a piece at a time:
//   // @ts-region-start <name>
//   ...code...
//   // @ts-region-end <name>
// A region must be whole top-level statements of one <script> (not inside a function or an IIFE).
// Every inline <script> is copied into two files that keep index.html's line and column numbers (everything else is
// blanked): checked.js has only the marked parts (under "// @ts-check"); rest.js has the rest of the code, which is not
// checked but tells TypeScript what the global names are. So an error at line N is at line N of index.html.
// Declarations for the libraries the page loads from a CDN are in typecheck-globals.d.ts.
// Exit code 1 on any type error or problem (GitHub Actions marks the run failed and shows each error on its line).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');

function fail(msg) { console.error('❌ ' + msg); process.exit(1); }

let ts;
try { ts = require(process.env.TS_MODULE || 'typescript'); }
catch (e) { fail('TypeScript not found (npm install typescript, or set TS_MODULE): ' + e.message); }

const htmlPath = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const globalsPath = path.join(__dirname, 'typecheck-globals.d.ts');
let html;
try { html = fs.readFileSync(htmlPath, 'utf8'); } catch (e) { fail('cannot read ' + htmlPath + ': ' + e.message); }
if (!fs.existsSync(globalsPath)) fail('missing ' + globalsPath);

// 1) inline scripts — the same rule as the browser: from <script ...> to the first </script>; external (src=) and
//    non-JavaScript types are skipped.
const keep = new Uint8Array(html.length);            // 1 = a character of inline script code
const starts = [];                                    // where each script's code begins
const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
let m, nScripts = 0;
while ((m = re.exec(html))) {
  const attrs = m[1] || '';
  if (/\bsrc\s*=/.test(attrs) || /\btype\s*=\s*["']?(?!text\/javascript|module)[^"'\s>]/.test(attrs)) continue;
  if (/\btype\s*=\s*["']?module/.test(attrs)) fail('a <script type="module"> is not supported by this checker yet');
  const s = m.index + m[0].indexOf('>') + 1, e = s + m[2].length;
  keep.fill(1, s, e); starts.push(s); nScripts++;
}
if (!nScripts) fail('no inline <script> found in ' + htmlPath);

// 2) marked regions (inside script code, paired, not nested)
const marks = /\/\/[ \t]*@ts-region-(start|end)[ \t]+([\w-]+)/g;
const regions = []; let open = null;
while ((m = marks.exec(html))) {
  const line = html.slice(0, m.index).split('\n').length;
  if (!keep[m.index]) fail(`index.html:${line}: @ts-region-${m[1]} ${m[2]} is outside a <script>`);
  if (m[1] === 'start') {
    if (open) fail(`index.html:${line}: @ts-region-start ${m[2]} inside region "${open.name}" (line ${open.line}) — close it first`);
    open = { name: m[2], line, from: m.index };
  } else {
    if (!open || open.name !== m[2]) fail(`index.html:${line}: @ts-region-end ${m[2]} without its @ts-region-start`);
    regions.push({ name: open.name, line: open.line, endLine: line, from: open.from, to: m.index + m[0].length });
    open = null;
  }
}
if (open) fail(`index.html:${open.line}: @ts-region-start ${open.name} is never closed`);
if (!regions.length) fail('no // @ts-region-start … // @ts-region-end in ' + htmlPath + ' — nothing to check');

// 3) the two files, character for character in place (newlines kept, everything else a space)
const inRegion = new Uint8Array(html.length);
regions.forEach(r => inRegion.fill(1, r.from, r.to));
const rest = new Array(html.length), checked = new Array(html.length);
for (let i = 0; i < html.length; i++) {
  const c = html[i], nl = c === '\n' || c === '\r';
  rest[i] = keep[i] && !inRegion[i] ? c : (nl ? c : ' ');
  checked[i] = keep[i] && inRegion[i] ? c : (nl ? c : ' ');
}
// each <script> is its own program in the browser: a ';' just before its code (on the tag's '>', blanked anyway) so
// two scripts are never read as one statement
starts.forEach(s => { rest[s - 1] = ';'; if (inRegion[s]) checked[s - 1] = ';'; });
const head = '// @ts-check', head2 = '// @ts-nocheck';
const firstNl = html.indexOf('\n');
if (firstNl < Math.max(head.length, head2.length) || keep.subarray(0, firstNl).some(Boolean)) fail('line 1 of index.html must not be script code');
for (let i = 0; i < head.length; i++) checked[i] = head[i];
for (let i = 0; i < head2.length; i++) rest[i] = head2[i];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rudy-typecheck-'));
const restFile = path.join(dir, 'rest.js'), checkedFile = path.join(dir, 'checked.js');
fs.writeFileSync(restFile, rest.join(''));
fs.writeFileSync(checkedFile, checked.join(''));

// 4) TypeScript: strict for the marked code; scripts share one global scope like the page's <script>s do
const options = {
  allowJs: true, checkJs: false, noEmit: true, strict: true, skipLibCheck: true,
  target: ts.ScriptTarget.ES2022, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: [],
  moduleDetection: ts.ModuleDetectionKind.Legacy, noUnusedLocals: false, noUnusedParameters: false,
};
const program = ts.createProgram([restFile, checkedFile, globalsPath], options);
const diags = ts.getPreEmitDiagnostics(program);

let errors = 0;
diags.forEach(d => {
  const msg = ts.flattenDiagnosticMessageText(d.messageText, '\n');
  const cat = d.category === ts.DiagnosticCategory.Error ? 'error' : 'warning';
  if (cat === 'error') errors++;
  if (d.file) {
    const { line, character } = d.file.getLineAndCharacterOfPosition(d.start || 0);
    const f = d.file.fileName === restFile || d.file.fileName === checkedFile ? 'index.html' : path.relative(path.join(__dirname, '..'), d.file.fileName);
    const where = d.file.fileName === restFile ? ' (unchecked part: a syntax problem)' : '';
    console.log(`${f}:${line + 1}:${character + 1} - ${cat} TS${d.code}: ${msg}${where}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::${cat} file=${f},line=${line + 1},col=${character + 1},title=TS${d.code}::${msg.replace(/\r?\n/g, ' ')}`);
  } else {
    console.log(`${cat} TS${d.code}: ${msg}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::${cat} title=TS${d.code}::${msg.replace(/\r?\n/g, ' ')}`);
  }
});
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}

const lines = regions.reduce((n, r) => n + r.endLine - r.line + 1, 0);
const list = regions.map(r => `${r.name} (lines ${r.line}–${r.endLine})`).join(', ');
console.log(`TypeScript ${ts.version} · ${nScripts} scripts · checked ${regions.length} region(s), ${lines} lines: ${list}`);
if (errors) { console.log(`❌ ${errors} type error(s)`); process.exit(1); }
console.log('✅ no type errors');
