#!/usr/bin/env node
// dester command line. Today: `dester verify`. Exit codes: 0 trustworthy (or with caveats), 1 unproven passes or
// broken records found, 2 usage or file error. So a CI job can block a release on it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csvToRecords } from '../src/csv.mjs';
import { verify } from '../src/verify.mjs';
import { renderHtml, renderText } from '../src/report.mjs';
import { isPlaywrightReport, importPlaywright } from '../src/importers/playwright.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8')).version;

const HELP = `dester verify ${VERSION}: check that a test run's results are backed by proof.

Usage:
  dester verify <cases.csv | cases-repo-folder | playwright-report.json> [options]

Options:
  --evidence-root <dir>  folder that evidence paths are relative to (default: the CSV's folder)
  --report <file.html>   write the Trust Report here (default: trust-report.html next to the CSV)
  --no-report            do not write the HTML report
  --json                 print the full result as JSON instead of the summary
  --strict               also fail (exit 1) when Passes are only Supported
  --source <dir>         Playwright only: folder the spec files are in (default: the report's rootDir)
  -h, --help             show this help

Reads dester cases.csv, any CSV with Status/Result, Actual, Evidence columns (TestRail, Qase, Excel exports),
or a Playwright JSON report (reporter: [['json', { outputFile: 'results.json' }]]).
No AI, no network. Exit 0 = trustworthy, 1 = problems found, 2 = could not run.`;

function fail(msg) { console.error(`dester: ${msg}`); process.exit(2); }

function findCsvs(target) {
  const st = fs.statSync(target);
  if (st.isFile()) return [target];
  const out = [];
  const mods = path.join(target, 'modules');
  if (fs.existsSync(mods)) {
    for (const m of fs.readdirSync(mods).sort()) {
      const f = path.join(mods, m, 'cases.csv');
      if (fs.existsSync(f)) out.push(f);
    }
  }
  const legacy = path.join(target, '05_TEST_CASES.csv');
  if (!out.length && fs.existsSync(legacy)) out.push(legacy);
  return out;
}

function evidenceChecker(root) {
  return (p) => {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) return null; // a link: cannot check offline
    const full = path.isAbsolute(p) ? p : path.join(root, p);
    try {
      const st = fs.statSync(full);
      if (st.isDirectory()) return fs.readdirSync(full).length ? 'ok' : 'empty';
      return st.size > 0 ? 'ok' : 'empty';
    } catch { return 'missing'; }
  };
}

function main(argv) {
  const args = argv.slice(2);
  if (!args.length || args.includes('-h') || args.includes('--help')) { console.log(HELP); return 0; }
  const cmd = args.shift();
  if (cmd === '--version' || cmd === '-v') { console.log(VERSION); return 0; }
  if (cmd !== 'verify') fail(`unknown command "${cmd}". Try: dester verify <cases.csv>`);
  const opt = { report: null, noReport: false, json: false, strict: false, evidenceRoot: null, source: null };
  let target = null;
  while (args.length) {
    const a = args.shift();
    if (a === '--report') opt.report = args.shift();
    else if (a === '--no-report') opt.noReport = true;
    else if (a === '--json') opt.json = true;
    else if (a === '--strict') opt.strict = true;
    else if (a === '--evidence-root') opt.evidenceRoot = args.shift();
    else if (a === '--source') opt.source = args.shift();
    else if (a.startsWith('-')) fail(`unknown option ${a}`);
    else if (!target) target = a;
    else fail(`unexpected argument ${a}`);
  }
  if (!target) fail('give a cases.csv file or a cases repo folder');
  if (!fs.existsSync(target)) fail(`not found: ${target}`);
  let header = [];
  const records = [];
  let files = [];
  if (fs.statSync(target).isFile() && /\.json$/i.test(target)) {
    let report;
    try { report = JSON.parse(fs.readFileSync(target, 'utf8')); } catch (e) { fail(`could not read JSON: ${e.message}`); }
    if (!isPlaywrightReport(report)) fail('this JSON is not a Playwright JSON report (no suites/config)');
    const srcRoot = opt.source || (report.config && report.config.rootDir) || path.dirname(target);
    const readSource = (file) => { const full = path.isAbsolute(file) ? file : path.join(srcRoot, file); return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null; };
    const imported = importPlaywright(report, { readSource, reportPath: path.basename(target) });
    header = imported.header;
    records.push(...imported.records);
    files = [target];
    if (!records.length) fail('the Playwright report has no tests');
  } else {
    files = findCsvs(target);
    if (!files.length) fail(`no cases.csv found in ${target} (looked in modules/*/cases.csv and 05_TEST_CASES.csv)`);
    // Merge every module's CSV into one run. Header = union of columns.
    for (const f of files) {
      const { header: h, records: r } = csvToRecords(fs.readFileSync(f, 'utf8'));
      for (const x of h) if (!header.includes(x)) header.push(x);
      const rel = path.relative(process.cwd(), f);
      for (const rec of r) { rec._row = `${rel}:${rec._row}`; records.push(rec); }
    }
    if (!records.length) fail('the CSV has a header but no cases');
  }
  const base = fs.statSync(target).isFile() ? path.dirname(target) : target;
  const root = opt.evidenceRoot || base;
  const result = verify(records, header, { evidenceExists: evidenceChecker(root) });
  const source = files.length === 1 ? path.relative(process.cwd(), files[0]) : `${path.relative(process.cwd(), target) || '.'} (${files.length} modules)`;

  if (opt.json) console.log(JSON.stringify(result, null, 2));
  else console.log(renderText(result, source));
  if (!opt.noReport) {
    const out = opt.report || path.join(base, 'trust-report.html');
    fs.writeFileSync(out, renderHtml(result, { source, version: VERSION }));
    if (!opt.json) console.log(`Trust Report: ${out}`);
  }
  const bad = result.levels.error > 0 || result.counts.tiers.Unproven > 0 || (opt.strict && result.counts.tiers.Supported > 0);
  return bad ? 1 : 0;
}

try { process.exitCode = main(process.argv); } catch (e) { fail(e.message); }
