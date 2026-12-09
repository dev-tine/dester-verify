import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { importPlaywright, extractBody, hasAssertion, isPlaywrightReport } from '../src/importers/playwright.mjs';
import { verify } from '../src/verify.mjs';

// A real report from Playwright 1.63 (paths rewritten to /qa/checks), and its spec file.
const report = JSON.parse(fs.readFileSync(new URL('./fixtures/playwright-results.json', import.meta.url), 'utf8'));
const spec = fs.readFileSync(new URL('./fixtures/shop.spec.mjs.txt', import.meta.url), 'utf8');
const readSource = (f) => (f === 'shop.spec.mjs' ? spec : null);
const run = (opts = {}) => {
  const { header, records } = importPlaywright(report, { readSource, ...opts });
  return verify(records, header, { evidenceExists: (p) => (p.endsWith('.png') ? 'ok' : 'missing'), today: new Date('2026-12-10') });
};
const byId = (r, id) => r.cases.find((c) => c.id === id);

test('detects a Playwright report', () => {
  assert.ok(isPlaywrightReport(report));
  assert.ok(!isPlaywrightReport({ suites: [] }));
});

test('maps Playwright statuses to dester labels and keeps case IDs from titles', () => {
  const r = run();
  assert.equal(byId(r, 'TC-CHK-006').label, 'Pass');
  assert.equal(byId(r, 'TC-CHK-029').label, 'Bug');
  assert.equal(byId(r, 'TC-CART-031').label, 'Flaky');
  assert.equal(byId(r, 'TC-CHK-039').label, 'Not run');
  assert.equal(r.counts.executed, 4);
  assert.equal(r.counts.planned, 5);
});

test('a pass with a screenshot and an expect() is Proven', () => {
  assert.equal(byId(run(), 'TC-CHK-006').tier, 'Proven');
});

test('a pass with no expect() in its body is flagged', () => {
  const c = byId(run(), 'TC-CHK-027');
  assert.equal(c.tier, 'Supported');
  assert.ok(c.findings.some((f) => f.code === 'PASS_NO_ASSERTION'));
});

test('a pass with no screenshot or trace is Supported, not Proven', () => {
  const r = verify(...Object.values((() => {
    const { header, records } = importPlaywright(report, { readSource });
    for (const x of records) if (x.Status === 'Pass') x.Evidence = 'report:results.json';
    return { records, header };
  })()), { today: new Date('2026-12-10') });
  const c = byId(r, 'TC-CHK-006');
  assert.equal(c.tier, 'Supported');
  assert.ok(c.findings.some((f) => f.code === 'AUTO_NO_ARTIFACT'));
});

test('without the spec files the assertion check is skipped, not guessed', () => {
  const c = byId(run({ readSource: () => null }), 'TC-CHK-027');
  assert.ok(c.findings.some((f) => f.code === 'ASSERT_NOT_CHECKED'));
  assert.ok(!c.findings.some((f) => f.code === 'PASS_NO_ASSERTION'));
});

test('extractBody handles braces in strings and comments', () => {
  const src = "test('a', async () => {\n  const s = '}'; // }\n  /* { */ expect(1).toBe(1);\n});\n";
  const body = extractBody(src, 1, 1);
  assert.ok(body.endsWith('}'));
  assert.ok(hasAssertion(body));
  assert.ok(!hasAssertion("{ await page.click('#x'); // expect(x) later\n }"));
  assert.ok(hasAssertion('{ await expect.soft(page).toHaveTitle(/x/) }'));
});

test('TestRail and Qase status words', () => {
  const H = ['ID', 'Expected', 'Status', 'Actual', 'Run by', 'Method', 'Run date', 'Evidence'];
  const row = (Status) => ({ _row: 1, ID: Status, Expected: 'x', Status, Actual: 'seen 1', 'Run by': 'Ana', Method: 'manual', 'Run date': '2026-12-01', Evidence: '' });
  const r = verify(['Passed', 'Failed', 'Retest', 'Untested', 'Skipped', 'Blocked'].map(row), H, { today: new Date('2026-12-10') });
  assert.deepEqual(r.cases.map((c) => c.label), ['Pass', 'Bug', 'Not run', 'Not run', 'Not run', 'Blocked']);
  assert.ok(r.cases[1].findings.some((f) => f.code === 'FAILED_NOT_REFEREED'));
});
