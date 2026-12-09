// dester verify core. Pure: no file system, no network, no AI, so the same code can run in a browser later.
// Input: records (one per case) in dester's cases.csv shape, plus a function that says whether an evidence path
// exists and is not empty. Output: findings per case, a trust tier per Pass, honest counts and a re-check sample.
import { EXECUTED, NOT_EXECUTED, VAGUE_ACTUAL, normLabel, normBasis } from './rules.mjs';

// Column names dester uses, plus common names from TestRail, Qase and Excel sheets.
const COLS = {
  id: ['ID', 'Case ID', 'Test ID', 'Key'],
  title: ['Title', 'Name', 'Summary', 'Test Case'],
  module: ['Module', 'Section', 'Suite', 'Component'],
  priority: ['Priority'],
  basis: ['Basis'],
  expected: ['Expected', 'Expected Result'],
  status: ['Status', 'Result'],
  actual: ['Actual', 'Actual Result', 'Comment'],
  runBy: ['Run by', 'Tested By', 'Executed By', 'Assignee'],
  method: ['Method'],
  runDate: ['Run date', 'Tested On', 'Executed On', 'Date'],
  evidence: ['Evidence', 'Attachments', 'Evidence path'],
};

export function mapColumns(header) {
  const lower = header.map((h) => h.toLowerCase());
  const map = {};
  for (const [key, names] of Object.entries(COLS)) {
    const k = names.map((n) => lower.indexOf(n.toLowerCase())).find((i) => i >= 0);
    map[key] = k === undefined ? null : header[k];
  }
  return map;
}

const HUMAN_CONFIRM = /^(human|confirmed|confirmation|seen by|confirmed by)\b/i;
const isAI = (who) => /^(ai|claude|bot|agent|playwright)$/i.test((who || '').trim());

// Seeded random so the same file always gives the same sample (a re-run must be reproducible).
function seeded(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function verify(records, header, { evidenceExists = () => null, today = new Date(), seed = 'dester', samplePct = 20 } = {}) {
  const col = mapColumns(header);
  const get = (r, k) => (col[k] ? r[col[k]] || '' : '');
  const fileFindings = [];
  if (!col.status) fileFindings.push({ code: 'NO_STATUS_COLUMN', level: 'error', msg: 'No Status or Result column, so nothing can be verified.' });
  if (!col.evidence) fileFindings.push({ code: 'NO_EVIDENCE_COLUMN', level: 'warn', msg: 'No Evidence column: no Pass can be proven by a file.' });
  if (!col.actual) fileFindings.push({ code: 'NO_ACTUAL_COLUMN', level: 'warn', msg: 'No Actual column: no result records what was really seen.' });

  const seen = new Map();
  const cases = records.map((r) => {
    const c = {
      row: r._row, id: get(r, 'id') || `(row ${r._row})`, title: get(r, 'title'), module: get(r, 'module'),
      priority: get(r, 'priority'), rawStatus: get(r, 'status'), actual: get(r, 'actual'), runBy: get(r, 'runBy'),
      method: get(r, 'method'), runDate: get(r, 'runDate'), evidence: get(r, 'evidence'), expected: get(r, 'expected'),
      rawBasis: get(r, 'basis'), findings: [],
    };
    const f = (code, level, msg) => c.findings.push({ code, level, msg });
    c.label = normLabel(c.rawStatus);
    c.basis = normBasis(c.rawBasis);

    if (seen.has(c.id)) f('DUPLICATE_ID', 'error', `Same ID as row ${seen.get(c.id)}. Counts would double.`);
    else seen.set(c.id, c.row);

    if (c.label === 'Bug' && /^fail/i.test(c.rawStatus.trim())) f('FAILED_NOT_REFEREED', 'info', `"${c.rawStatus}" is counted as Bug. A failure is a Bug only after ruling out Setup (my data or environment) and Flaky.`);
    if (c.label === null) { f('UNKNOWN_LABEL', 'error', `"${c.rawStatus}" is not one of the 8 result labels.`); c.label = 'Not run'; }
    else if (c.label === '') { c.label = 'Not run'; }
    if (c.basis === null) f('UNKNOWN_BASIS', 'warn', `Basis "${c.rawBasis}" is not Confirmed, Observed, Hypothesis or Standard.`);
    if (c.label === 'Setup') f('SETUP_IS_NOT_FINAL', 'error', 'Setup means my data or environment was wrong. Fix and rerun; it can never be a final result.');

    const executed = EXECUTED.includes(c.label);
    if (executed) {
      const missing = [];
      if (!c.runBy) missing.push('Run by');
      if (!c.method) missing.push('Method');
      if (!c.runDate) missing.push('Run date');
      if (missing.length) f('MISSING_RECORD', 'warn', `No ${missing.join(', ')}. Core rule: a result without who, how and when is Not run.`);
      if (c.runDate) {
        const d = new Date(c.runDate);
        if (Number.isNaN(d.getTime())) f('BAD_DATE', 'warn', `Run date "${c.runDate}" is not a date.`);
        else if (d.getTime() > today.getTime() + 86400000) f('FUTURE_DATE', 'error', `Run date ${c.runDate} is in the future.`);
      }
    }

    if (c.label === 'Pass') {
      // Is there a concrete value seen?
      const vague = !c.actual || VAGUE_ACTUAL.test(c.actual.trim());
      if (!c.actual) f('PASS_NO_ACTUAL', 'unproven', 'Pass with no actual value recorded. Nothing says what was seen.');
      else if (vague) f('PASS_VAGUE_ACTUAL', 'unproven', `Actual is "${c.actual}". That is a feeling, not a value seen. Core rule 5: recorded as Not run.`);
      if (!c.expected) f('PASS_NO_EXPECTED', 'unproven', 'Pass with no expected result. It asserts nothing, so it cannot fail.');

      // Evidence: a file that exists, or (humans only) a written confirmation plus a concrete actual.
      let proof = 'none';
      if (c.evidence) {
        if (HUMAN_CONFIRM.test(c.evidence)) {
          if (isAI(c.runBy)) f('AI_CLAIMS_HUMAN_CONFIRM', 'unproven', 'Evidence says human confirmation but the run is by the AI.');
          else proof = 'human';
        } else {
          const paths = c.evidence.split(/[;|]/).map((p) => p.trim()).filter(Boolean);
          const onlyReport = paths.every((p) => p.startsWith('report:'));
          const states = paths.filter((p) => !p.startsWith('report:')).map((p) => [p, p.startsWith('inline:') ? 'ok' : evidenceExists(p)]);
          const bad = states.filter(([, s]) => s === 'missing' || s === 'empty');
          const unchecked = states.filter(([, s]) => s === null || s === undefined);
          for (const [p, s] of bad) f(s === 'missing' ? 'EVIDENCE_MISSING' : 'EVIDENCE_EMPTY', 'unproven', `Evidence "${p}" ${s === 'missing' ? 'does not exist' : 'is an empty file'}.`);
          if (onlyReport) { proof = 'log'; f('AUTO_NO_ARTIFACT', 'weak', 'Passed in the automation report, but no screenshot or trace was kept. Set screenshot or trace to "on" to make it provable.'); }
          else if (!bad.length && unchecked.length) { proof = 'unchecked'; f('EVIDENCE_NOT_CHECKED', 'warn', 'Evidence path could not be checked (link or no evidence folder given).'); }
          else if (!bad.length) proof = 'file';
        }
      } else if (isAI(c.runBy)) {
        f('AI_PASS_NO_EVIDENCE', 'unproven', 'Pass by the AI with no evidence file. The AI must leave proof.');
      } else if (!vague) {
        proof = 'human';
        f('HUMAN_PASS_NO_FILE', 'info', 'Human Pass with a value seen but no file. Accepted as human-confirmed, lower trust.');
      }
      // A vague actual with no evidence is already flagged above; one finding per problem.

      if (r._assertCheck === 'none') f('PASS_NO_ASSERTION', 'weak', 'No expect() or assert found in the test body. A test that checks nothing always passes. If the checks live in helper functions, this is a false alarm.');
      if (r._assertCheck === 'unknown') f('ASSERT_NOT_CHECKED', 'info', 'Could not read the test body to look for assertions.');
      if (c.basis === 'Hypothesis') f('PASS_ON_GUESS', 'weak', 'Expected result is a Hypothesis (from code or a guess). The app matches the guess, not a confirmed rule.');
      if (c.basis === 'Observed') f('PASS_ON_OBSERVED', 'weak', 'Expected result is Observed: the app did it, nobody confirmed it should. This Pass can only ever agree with the app.');

      const unproven = c.findings.some((x) => x.level === 'unproven');
      const weak = c.findings.some((x) => x.level === 'weak');
      c.tier = unproven ? 'Unproven' : proof === 'file' && !weak ? 'Proven' : 'Supported';
      c.proof = proof;
    }

    if (c.label === 'Bug') {
      if (!c.actual || VAGUE_ACTUAL.test(c.actual)) f('BUG_NO_ACTUAL', 'warn', 'Bug with no actual value. A developer cannot reproduce "it broke".');
      if (!c.evidence) f('BUG_NO_EVIDENCE', 'warn', 'Bug with no evidence path.');
    }
    if (c.label === 'Blocked' && !c.actual) f('BLOCKED_NO_REASON', 'info', 'Blocked with no reason. Say what blocked it so it can be unblocked.');
    return c;
  });

  // Counts, the dester way: Blocked is never executed.
  const n = (pred) => cases.filter(pred).length;
  const by = {};
  for (const l of [...EXECUTED, ...NOT_EXECUTED, 'Setup']) by[l] = n((c) => c.label === l);
  const executed = EXECUTED.reduce((s, l) => s + by[l], 0);
  const planned = executed + NOT_EXECUTED.reduce((s, l) => s + by[l], 0) + by.Setup;
  const passes = cases.filter((c) => c.label === 'Pass');
  const tiers = { Proven: 0, Supported: 0, Unproven: 0 };
  for (const p of passes) tiers[p.tier]++;
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
  // What a typical report shows: Blocked counted as run, every Pass taken at face value.
  const naiveRun = executed + by.Blocked;
  const counts = {
    total: cases.length, by, executed, planned, tiers,
    reportedPassRate: pct(by.Pass, executed),
    blockedAsRunCoverage: pct(naiveRun, planned),
    verifiedPassRate: pct(tiers.Proven + tiers.Supported, executed),
    provenPassRate: pct(tiers.Proven, executed),
    coverage: pct(executed, planned),
  };

  // Re-check sample (decided 2026-11-30): every P1 Pass, every Bug, every human-only or Observed-basis Pass,
  // plus a seeded 20% random of the rest of the Passes.
  const isP1 = (p) => /^(p1|1|critical|highest|blocker)$/i.test(p.trim());
  const must = cases.filter((c) => (c.label === 'Pass' && c.tier !== 'Unproven' && (isP1(c.priority) || c.proof === 'human' || c.basis === 'Observed')) || c.label === 'Bug');
  const rest = passes.filter((c) => !must.includes(c) && c.tier !== 'Unproven');
  const rnd = seeded(seed + cases.length);
  const pick = [...rest].sort((a, b) => a.id.localeCompare(b.id)).map((c) => [rnd(), c]).sort((a, b) => a[0] - b[0])
    .slice(0, Math.ceil((rest.length * samplePct) / 100)).map(([, c]) => c);
  const sample = [...must.map((c) => ({ id: c.id, why: c.label === 'Bug' ? 'Bug' : isP1(c.priority) ? 'P1 Pass' : c.proof === 'human' ? 'Human-only Pass' : 'Observed basis' })),
    ...pick.map((c) => ({ id: c.id, why: `Random ${samplePct}%` }))];

  const all = cases.flatMap((c) => c.findings.map((x) => ({ ...x, id: c.id })));
  const level = (l) => all.filter((x) => x.level === l).length + fileFindings.filter((x) => x.level === l).length;
  const verdict = level('error') ? 'Records broken' : tiers.Unproven ? 'Not trustworthy yet' : tiers.Supported ? 'Trustworthy with caveats' : 'Trustworthy';
  return { columns: col, fileFindings, cases, counts, sample, verdict, levels: { error: level('error'), unproven: level('unproven'), weak: level('weak'), warn: level('warn'), info: level('info') } };
}
