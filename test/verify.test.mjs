import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verify } from '../src/verify.mjs';

const H = ['ID', 'Title', 'Priority', 'Basis', 'Expected', 'Status', 'Actual', 'Run by', 'Method', 'Run date', 'Evidence'];
const files = { 'ok.txt': 'ok', 'empty.txt': 'empty' };
const exists = (p) => files[p] || 'missing';
const today = new Date('2026-12-09');
let n = 0;
const rec = (o) => ({ _row: ++n, ID: `TC-${n}`, Title: 't', Priority: 'P2', Basis: 'Confirmed', Expected: 'Total 10.00', Status: 'Pass', Actual: 'Total 10.00', 'Run by': 'AI', Method: 'Playwright', 'Run date': '2026-12-08', Evidence: 'ok.txt', ...o });
const run = (rows) => verify(rows, H, { evidenceExists: exists, today });
const codes = (r, i = 0) => r.cases[i].findings.map((f) => f.code);

test('a clean Pass is Proven', () => {
  const r = run([rec()]);
  assert.equal(r.cases[0].tier, 'Proven');
  assert.equal(r.verdict, 'Trustworthy');
});

test('vague actuals are Unproven, including Taglish', () => {
  for (const a of ['okay na', 'OK', 'works', 'looks fine', 'as expected', 'passed', 'goods', 'n/a', '-']) {
    const r = run([rec({ Actual: a })]);
    assert.equal(r.cases[0].tier, 'Unproven', a);
    assert.ok(codes(r).includes('PASS_VAGUE_ACTUAL'), a);
  }
});

test('missing and empty evidence files are Unproven', () => {
  assert.ok(codes(run([rec({ Evidence: 'gone.png' })])).includes('EVIDENCE_MISSING'));
  assert.ok(codes(run([rec({ Evidence: 'empty.txt' })])).includes('EVIDENCE_EMPTY'));
});

test('AI Pass without evidence is Unproven; human Pass with a value is Supported', () => {
  assert.equal(run([rec({ Evidence: '' })]).cases[0].tier, 'Unproven');
  const h = run([rec({ Evidence: '', 'Run by': 'Destine', Method: 'manual' })]);
  assert.equal(h.cases[0].tier, 'Supported');
  assert.equal(h.cases[0].proof, 'human');
});

test('AI cannot claim a human confirmation', () => {
  assert.ok(codes(run([rec({ Evidence: 'confirmed by Destine' })])).includes('AI_CLAIMS_HUMAN_CONFIRM'));
});

test('Pass with no expected result asserts nothing', () => {
  assert.ok(codes(run([rec({ Expected: '' })])).includes('PASS_NO_EXPECTED'));
});

test('Hypothesis or Observed basis caps a Pass at Supported', () => {
  assert.equal(run([rec({ Basis: 'Hypothesis' })]).cases[0].tier, 'Supported');
  assert.equal(run([rec({ Basis: 'Seen' })]).cases[0].tier, 'Supported'); // old word for Observed
});

test('counting follows core-rules: Blocked is not executed', () => {
  const r = run([rec(), rec({ Status: 'Bug' }), rec({ Status: 'Blocked', Actual: 'no access' }), rec({ Status: '' }), rec({ Status: 'Excluded' })]);
  assert.equal(r.counts.executed, 2);
  assert.equal(r.counts.planned, 5);
  assert.equal(r.counts.reportedPassRate, 50);
  assert.equal(r.counts.coverage, 40);
  assert.equal(r.counts.blockedAsRunCoverage, 60);
});

test('broken records: unknown label, duplicate ID, Setup, future date', () => {
  const r = run([rec({ Status: 'Passed-ish' }), rec({ ID: 'DUP' }), rec({ ID: 'DUP' }), rec({ Status: 'Setup' }), rec({ 'Run date': '2027-03-01' })]);
  const all = r.cases.flatMap((c) => c.findings.map((f) => f.code));
  for (const c of ['UNKNOWN_LABEL', 'DUPLICATE_ID', 'SETUP_IS_NOT_FINAL', 'FUTURE_DATE']) assert.ok(all.includes(c), c);
  assert.equal(r.verdict, 'Records broken');
});

test('missing who, how or when is flagged on executed results', () => {
  assert.ok(codes(run([rec({ 'Run by': '', Method: '', 'Run date': '' })])).includes('MISSING_RECORD'));
});

test('re-check sample: every P1 Pass and Bug, plus a stable random pick', () => {
  const rows = [rec({ Priority: 'P1' }), rec({ Status: 'Bug' }), ...Array.from({ length: 10 }, () => rec())];
  const a = run(rows).sample;
  const b = run(rows).sample;
  assert.deepEqual(a, b);
  assert.ok(a.some((s) => s.why === 'P1 Pass'));
  assert.ok(a.some((s) => s.why === 'Bug'));
  assert.equal(a.filter((s) => s.why.startsWith('Random')).length, 2);
});

test('TestRail-style column names are understood', () => {
  const h = ['Case ID', 'Title', 'Expected Result', 'Result', 'Actual Result', 'Tested By', 'Tested On', 'Attachments'];
  const r = verify([{ _row: 2, 'Case ID': 'C1', Title: 't', 'Expected Result': 'x', Result: 'Passed', 'Actual Result': 'x shown', 'Tested By': 'Ana', 'Tested On': '2026-12-01', Attachments: 'ok.txt' }], h, { evidenceExists: exists, today });
  assert.equal(r.cases[0].label, 'Pass');
  assert.equal(r.cases[0].tier, 'Proven');
});

test('no Status column is a file error', () => {
  const r = verify([{ _row: 2, ID: 'x' }], ['ID'], { today });
  assert.equal(r.fileFindings[0].code, 'NO_STATUS_COLUMN');
});
