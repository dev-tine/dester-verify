# dester verify

Author: Destine April | Version: 0.2.0 | License: MIT

> Most QA reports tell you what passed. A dester Trust Report proves it.

Checks whether a test run's results are backed by proof. It reads a test run (dester `cases.csv`, or a TestRail,
Qase or Excel export) and flags every Pass with no real value seen, every missing or empty evidence file, every
count that does not add up, and every Pass that rests on a guess. Then it shows the pass rate you can actually
stand behind.

No AI, no network, no dependencies. Same file in, same answer out.

## Try it in one minute

```bash
git clone https://github.com/dev-tine/dester-verify.git
cd dester-verify
node bin/dester.mjs verify demo/cases.csv
```

Needs Node 18 or newer. Nothing to install.

Real output on the demo run (40 fictional cases for "QA Demo Shop"):

```
Verdict: Records broken

Pass rate as reported:       87.5%  (28 Pass of 32 executed)
Pass rate you can stand by:  68.8%  (Proven 18 + Supported 4)
Unproven passes:             6
Executed / Planned:          32 / 40  (Blocked 3 not counted as executed)
```

It also writes `trust-report.html`: one page you can open offline or attach to an email.

## Use it on your own run

```bash
node bin/dester.mjs verify path/to/cases.csv --evidence-root path/to/qa-project-folder
node bin/dester.mjs verify path/to/product-test-cases     # a dester cases repo: reads every modules/*/cases.csv
node bin/dester.mjs verify playwright-report/results.json  # a Playwright JSON report
```

### Playwright

Add the JSON reporter to `playwright.config`, and keep screenshots or traces so a Pass can be proven:

```js
reporter: [['json', { outputFile: 'results.json' }]],
use: { screenshot: 'on', trace: 'retain-on-failure' },
```

Each test becomes a case. A case ID in the title (`TC-CHK-006 Order total`) is kept, `@p1` tags set the
priority. Passed is Pass, failed is Bug (not yet refereed), flaky is Flaky, skipped is Not run. verify also reads
each passing test's body from the spec file and flags a test with no `expect()` or `assert` in it: a test that
checks nothing always passes. Use `--source <dir>` if the spec files are not at the report's `rootDir`.

### TestRail, Qase and spreadsheets

Status words are mapped to the one label list: Passed is Pass, Failed is Bug (with a note to referee it first),
Retest, Untested, Skipped and Invalid are Not run, Blocked is Blocked.

| Option | Does |
|---|---|
| `--evidence-root <dir>` | Folder that evidence paths are relative to (default: the CSV's folder) |
| `--report <file.html>` | Where to write the Trust Report (default: `trust-report.html` next to the CSV) |
| `--no-report` | Summary only |
| `--json` | Full result as JSON, for other tools |
| `--strict` | Also fail when a Pass is only Supported |

Exit code: `0` trustworthy, `1` problems found, `2` could not run. So a CI job can block a release on it.

Columns it understands: `ID`/`Case ID`, `Title`, `Priority`, `Basis`, `Expected`/`Expected Result`,
`Status`/`Result`, `Actual`/`Actual Result`, `Run by`/`Tested By`, `Method`, `Run date`/`Tested On`,
`Evidence`/`Attachments`. Several evidence files go in one cell, separated by `;`.

## What it checks

| Check | Result |
|---|---|
| Pass with no actual value, or a vague one (`okay na`, `works`, `looks fine`, `as expected`) | Unproven |
| Pass with no expected result (it asserts nothing, so it cannot fail) | Unproven |
| Evidence file missing or empty | Unproven |
| AI Pass with no evidence file, or an AI claiming "confirmed by" a human | Unproven |
| Pass whose expected result is a Hypothesis or only Observed | Supported at best |
| Human Pass with a real value but no file | Supported |
| Unknown label, duplicate ID, `Setup` left as a final label, run date in the future | Broken record |
| Executed result with no who, how or when | Warning |
| Playwright Pass with no `expect()` or `assert` in the test body | Supported at best |
| Playwright Pass with no screenshot or trace kept | Supported at best |
| Counts: Blocked never counts as executed | Shown with the math |

Every Pass gets a tier: **Proven** (file exists, real value, Confirmed or Standard basis), **Supported** (real
value, but proof is a person's word or the expected result was never confirmed), or **Unproven**.

It also picks a **re-check sample** for a second person: every P1 Pass, every Bug, every human-only or
Observed-basis Pass, plus 20% of the other Passes at random (same file gives the same pick).

## Limits

- It checks the records, not the app. A Proven Pass means the proof exists and is not empty, not that someone
  looked at it. Re-running the sample is the next step (planned).
- Evidence given as a link (`https://...`) cannot be checked offline and is marked as not checked.
- The "no assertion" check reads the test body only. Checks hidden in helper functions or page objects show as a
  false alarm, so it lowers a Pass to Supported instead of calling it Unproven.
- Not tested yet on real TestRail or Qase export files, only on their column and status names.

## The rules behind it

Part of the dester QA method by Destine April. The checks enforce four rules:

1. No evidence, no pass. A Pass needs the value actually seen, and proof.
2. A guess is a hypothesis. An expected result read from code or assumed is labelled, never treated as confirmed.
3. Blocked is never executed. `Executed = Pass + Bug + Flaky + Observation`; `Planned = Executed + Blocked + Not run + Excluded`.
4. One label list: Pass, Bug, Flaky, Observation, Blocked, Not run, Excluded, Setup (Setup is never final).
