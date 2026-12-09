// Trust Report: one self-contained HTML file, no external assets, safe to email or open offline.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const LEVEL_TEXT = { error: 'Broken record', unproven: 'Unproven', weak: 'Weak basis', warn: 'Warning', info: 'Note' };

export function renderHtml(result, { source = '', generated = new Date(), version = '' } = {}) {
  const { counts: k, cases, sample, verdict, fileFindings, levels } = result;
  const flagged = cases.filter((c) => c.findings.some((f) => f.level !== 'info'));
  const verdictClass = verdict === 'Trustworthy' ? 'ok' : verdict === 'Trustworthy with caveats' ? 'mid' : 'bad';
  const row = (c) => `<tr><td class="mono">${esc(c.id)}</td><td>${esc(c.title)}</td><td>${esc(c.rawStatus || 'Not run')}</td><td>${c.tier ? `<span class="tier ${c.tier}">${c.tier}</span>` : ''}</td><td><ul>${c.findings.map((f) => `<li><span class="lv ${f.level}">${LEVEL_TEXT[f.level]}</span> ${esc(f.msg)}</li>`).join('')}</ul></td></tr>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Trust Report: ${esc(source)}</title>
<style>
:root{--ink:#1d2330;--mute:#5d6678;--line:#e3e6ec;--ok:#1f7a4d;--mid:#a86a00;--bad:#b42318;--bg:#f7f8fa}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:1080px;margin:0 auto;padding:32px 20px 64px}h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:36px 0 10px}
.sub{color:var(--mute);margin:0 0 24px}.verdict{display:inline-block;padding:6px 14px;border-radius:999px;font-weight:600;color:#fff}
.verdict.ok{background:var(--ok)}.verdict.mid{background:var(--mid)}.verdict.bad{background:var(--bad)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-top:20px}
.tile{background:#fff;border:1px solid var(--line);border-radius:10px;padding:14px 16px}.tile b{display:block;font-size:30px;line-height:1.1}
.tile span{color:var(--mute);font-size:13px}.tile.hl{border-color:var(--ink);border-width:2px}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}
th,td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid var(--line);font-size:14px}th{background:#eef0f4;font-weight:600}
td ul{margin:0;padding-left:0;list-style:none}td li{margin:2px 0}.mono{font-family:ui-monospace,Consolas,monospace;white-space:nowrap}
.lv,.tier{display:inline-block;font-size:12px;font-weight:600;padding:1px 7px;border-radius:5px;margin-right:4px;white-space:nowrap}
.lv.error,.tier.Unproven,.lv.unproven{background:#fde8e6;color:var(--bad)}.lv.weak,.tier.Supported,.lv.warn{background:#fff3d6;color:var(--mid)}
.lv.info{background:#eef0f4;color:var(--mute)}.tier.Proven{background:#e3f4ea;color:var(--ok)}
.math{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 16px;font-family:ui-monospace,Consolas,monospace;font-size:13px;white-space:pre-wrap}
footer{color:var(--mute);font-size:13px;margin-top:40px}
</style></head><body><main>
<h1>Trust Report</h1>
<p class="sub">${esc(source)} · ${esc(generated.toISOString().slice(0, 10))} · dester verify ${esc(version)} · checks run by script, no AI</p>
<span class="verdict ${verdictClass}">${esc(verdict)}</span>
<div class="tiles">
<div class="tile"><b>${k.reportedPassRate}%</b><span>Pass rate as reported (${k.by.Pass} Pass of ${k.executed} executed)</span></div>
<div class="tile hl"><b>${k.verifiedPassRate}%</b><span>Pass rate you can stand behind (Proven + Supported)</span></div>
<div class="tile"><b>${k.tiers.Unproven}</b><span>Passes with no real proof</span></div>
<div class="tile"><b>${k.coverage}%</b><span>Planned cases actually executed (${k.executed} of ${k.planned})</span></div>
</div>
${k.by.Blocked ? `<p class="sub" style="margin-top:14px">Blocked is not executed. If the ${k.by.Blocked} Blocked cases were counted as run (a common mistake), coverage would read ${k.blockedAsRunCoverage}% instead of ${k.coverage}%.</p>` : ''}

<h2>The math</h2>
<div class="math">Executed = Pass ${k.by.Pass} + Bug ${k.by.Bug} + Flaky ${k.by.Flaky} + Observation ${k.by.Observation} = ${k.executed}
Planned  = Executed ${k.executed} + Blocked ${k.by.Blocked} + Not run ${k.by['Not run']} + Excluded ${k.by.Excluded}${k.by.Setup ? ` + Setup ${k.by.Setup} (should be 0)` : ''} = ${k.planned}
Passes   = Proven ${k.tiers.Proven} + Supported ${k.tiers.Supported} + Unproven ${k.tiers.Unproven} = ${k.by.Pass}</div>
<p class="sub" style="margin-top:8px"><b>Proven</b>: evidence file exists, a real value was recorded, the expected result is Confirmed or Standard. <b>Supported</b>: real value, but the proof is a human's word or the expected result was never confirmed. <b>Unproven</b>: no value seen, no evidence, or the evidence file is missing or empty.</p>

${fileFindings.length ? `<h2>File problems</h2><ul>${fileFindings.map((f) => `<li><span class="lv ${f.level}">${LEVEL_TEXT[f.level]}</span> ${esc(f.msg)}</li>`).join('')}</ul>` : ''}

<h2>Cases to fix (${flagged.length})</h2>
${flagged.length ? `<table><thead><tr><th>ID</th><th>Title</th><th>Label</th><th>Tier</th><th>Why</th></tr></thead><tbody>${flagged.map(row).join('')}</tbody></table>` : '<p>None. Every executed case has a value seen and evidence.</p>'}

<h2>Re-check sample (${sample.length})</h2>
<p class="sub">Have someone other than the original tester re-run these: every P1 Pass, every Bug, every human-only or Observed-basis Pass, plus 20% of the other Passes picked at random (same file, same pick).</p>
${sample.length ? `<table><thead><tr><th>ID</th><th>Why picked</th></tr></thead><tbody>${sample.map((s) => `<tr><td class="mono">${esc(s.id)}</td><td>${esc(s.why)}</td></tr>`).join('')}</tbody></table>` : '<p>Nothing to re-check.</p>'}

<footer>Findings: ${levels.error} broken records, ${levels.unproven} unproven, ${levels.weak} weak basis, ${levels.warn} warnings. This report checks the records, not the app: a Proven Pass means the proof exists, not that a person looked at it. Rules: the dester method (no evidence, no pass; Blocked is never executed).</footer>
</main></body></html>`;
}

export function renderText(result, source) {
  const { counts: k, verdict, levels, cases, sample } = result;
  const lines = [];
  lines.push(`dester verify: ${source}`);
  lines.push(`Verdict: ${verdict}`);
  lines.push('');
  lines.push(`Pass rate as reported:       ${k.reportedPassRate}%  (${k.by.Pass} Pass of ${k.executed} executed)`);
  lines.push(`Pass rate you can stand by:  ${k.verifiedPassRate}%  (Proven ${k.tiers.Proven} + Supported ${k.tiers.Supported})`);
  lines.push(`Unproven passes:             ${k.tiers.Unproven}`);
  lines.push(`Executed / Planned:          ${k.executed} / ${k.planned}  (Blocked ${k.by.Blocked} not counted as executed)`);
  lines.push(`Findings: ${levels.error} broken, ${levels.unproven} unproven, ${levels.weak} weak basis, ${levels.warn} warnings`);
  const top = cases.filter((c) => c.findings.some((f) => ['error', 'unproven'].includes(f.level))).slice(0, 10);
  if (top.length) {
    lines.push('');
    lines.push('Top problems:');
    for (const c of top) {
      const f = c.findings.find((x) => x.level === 'error') || c.findings.find((x) => x.level === 'unproven');
      lines.push(`  ${c.id.padEnd(14)} ${f.msg}`);
    }
  }
  lines.push('');
  lines.push(`Re-check sample: ${sample.length} cases`);
  return lines.join('\n');
}
