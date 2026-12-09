// Playwright JSON reporter -> dester records. Pure: the caller passes readSource(file) if it wants the
// "test that asserts nothing" check (needs the spec files), else that check is skipped.
// Playwright's JSON report has no list of assertions, so that check reads the test body from the spec file.

export const PW_HEADER = ['ID', 'Title', 'Module', 'Priority', 'Basis', 'Expected', 'Status', 'Actual', 'Run by', 'Method', 'Run date', 'Evidence'];
const CASE_ID = /\b([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d{2,})\b/;
const ANSI = /\u001b\[[0-9;]*m/g;

export function isPlaywrightReport(obj) {
  return !!obj && typeof obj === 'object' && Array.isArray(obj.suites) && typeof obj.config === 'object';
}

function* walk(suites, parents = []) {
  for (const s of suites || []) {
    const chain = s.title && !/\.(m?[jt]sx?|cjs)$/.test(s.title) ? [...parents, s.title] : parents;
    for (const spec of s.specs || []) yield { spec, describe: chain };
    yield* walk(s.suites, chain);
  }
}

// Find the test body starting at (line, column) and return its text, or null.
export function extractBody(source, line, column = 1) {
  const lines = source.split(/\r?\n/);
  if (!line || line > lines.length) return null;
  const startIdx = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + Math.max(0, column - 1);
  const text = source.replace(/\r\n/g, '\n');
  // The body is the first "{" after the arrow or function keyword.
  const arrow = text.slice(startIdx).search(/=>\s*\{|function\s*\w*\s*\([^)]*\)\s*\{/);
  if (arrow < 0) return null;
  let i = text.indexOf('{', startIdx + arrow);
  const open = i;
  let depth = 0;
  let quote = null;
  for (; i < text.length; i++) {
    const c = text[i];
    const prev = text[i - 1];
    if (quote) { if (c === quote && prev !== '\\') quote = null; continue; }
    if (c === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 1; if (i <= 0) break; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    if (c === '}') { depth--; if (depth === 0) return text.slice(open, i + 1); }
  }
  return null;
}

const ASSERTION = /\bexpect\s*(\.\s*(soft|poll)\s*)?\(|\bassert\w*\s*[.(]|\.should\s*\(|\bexpect\s*\.\s*toPass\b/;
export function hasAssertion(body) {
  const noComments = body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  return ASSERTION.test(noComments);
}

export function importPlaywright(report, { readSource = null, reportPath = 'results.json' } = {}) {
  const records = [];
  let n = 0;
  for (const { spec, describe } of walk(report.suites)) {
    const multiProject = (spec.tests || []).length > 1;
    for (const t of spec.tests || []) {
      n++;
      const results = t.results || [];
      const last = results[results.length - 1] || {};
      const idMatch = (spec.title || '').match(CASE_ID);
      const baseId = idMatch ? idMatch[1] : `${spec.file}:${spec.line}`;
      const id = multiProject ? `${baseId} [${t.projectName || 'default'}]` : baseId;
      const title = (spec.title || '').replace(CASE_ID, '').replace(/^\s*[-:|]?\s*/, '').trim();
      const tags = [...(spec.tags || []), ...((spec.title || '').match(/@\w+/g) || [])].map((x) => x.replace(/^@/, '').toLowerCase());
      const pri = tags.find((x) => /^p[1-4]$/.test(x));

      let status;
      let actual = '';
      if (t.status === 'expected') {
        status = 'Pass';
        actual = `Test passed (${t.projectName || 'default'}, ${Math.round(last.duration || 0)} ms)`;
      } else if (t.status === 'flaky') {
        status = 'Flaky';
        actual = `Failed ${results.filter((r) => r.status !== 'passed').length} time(s), then passed on retry`;
      } else if (t.status === 'unexpected') {
        status = 'Bug';
        const err = (last.errors && last.errors[0]) || last.error || {};
        actual = String(err.message || err.value || `Test ${last.status || 'failed'}`).replace(ANSI, '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 3).join(' | ');
      } else {
        status = 'Not run';
        const ann = [...(t.annotations || []), ...(last.annotations || [])].find((a) => a.type === 'skip' || a.type === 'fixme');
        actual = ann ? `Skipped${ann.description ? `: ${ann.description}` : ''}` : '';
      }

      const artifacts = (last.attachments || []).filter((a) => /screenshot|trace|video/i.test(a.name || '') || /^image\//.test(a.contentType || ''))
        .map((a) => (a.path ? a.path : `inline:${a.name}`));
      const evidence = artifacts.length ? artifacts.join(';') : status === 'Pass' ? `report:${reportPath}` : '';

      const rec = {
        _row: n, ID: id, Title: title || spec.title, Module: describe.join(' > ') || spec.file, Priority: pri ? pri.toUpperCase() : '',
        Basis: '', Expected: 'Assertions in the test code', Status: status, Actual: actual, 'Run by': 'Playwright', Method: 'Playwright',
        'Run date': (last.startTime || '').slice(0, 10), Evidence: evidence, _automated: true,
      };
      if (readSource && status === 'Pass') {
        try {
          const src = readSource(spec.file);
          const body = src == null ? null : extractBody(src, spec.line, spec.column);
          rec._assertCheck = body == null ? 'unknown' : hasAssertion(body) ? 'found' : 'none';
        } catch { rec._assertCheck = 'unknown'; }
      }
      records.push(rec);
    }
  }
  return { header: PW_HEADER, records };
}
