// The one label list of the dester method (core rules). Keep in step with the method.
export const RESULT_LABELS = ['Pass', 'Bug', 'Flaky', 'Observation', 'Blocked', 'Not run', 'Excluded', 'Setup'];
export const EXECUTED = ['Pass', 'Bug', 'Flaky', 'Observation'];
export const NOT_EXECUTED = ['Blocked', 'Not run', 'Excluded'];
export const BASIS_LABELS = ['Confirmed', 'Observed', 'Hypothesis', 'Standard'];
// Older words that core-rules maps to a basis label.
export const BASIS_ALIASES = { seen: 'Observed', 'draft (from app)': 'Observed', unclear: 'Observed' };

// An "actual" that says nothing about what was seen. Core rule 5: "okay na" alone is Not run, not Pass.
export const VAGUE_ACTUAL = /^(ok(ay)?( na)?|okie|goods?|g|fine|works?( fine| na)?|working|looks (fine|good|ok(ay)?)|as expected|expected|same as expected|pass(ed)?|done|good|correct|yes|y|n\/?a|na|none|-+|\.+|tbd|todo|\?+)$/i;

// Status words used by TestRail, Qase, Xray and Excel sheets, mapped to the one label list.
// "Failed" maps to Bug for counting, with a note: a failure is only a Bug after the referee rules out Setup and Flaky.
export const LABEL_ALIASES = {
  passed: 'Pass', pass: 'Pass', ok: 'Pass',
  failed: 'Bug', fail: 'Bug', failure: 'Bug',
  'not run': 'Not run', notrun: 'Not run', 'not-run': 'Not run', 'not executed': 'Not run', untested: 'Not run',
  retest: 'Not run', skipped: 'Not run', skip: 'Not run', invalid: 'Not run', 'in progress': 'Not run', todo: 'Not run',
  blocker: 'Blocked',
};

export function normLabel(s) {
  const t = (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!t) return '';
  return RESULT_LABELS.find((l) => l.toLowerCase() === t) || LABEL_ALIASES[t] || null;
}

export function normBasis(s) {
  const t = (s || '').trim().toLowerCase();
  if (!t) return '';
  const hit = BASIS_LABELS.find((b) => b.toLowerCase() === t);
  return hit || BASIS_ALIASES[t] || null;
}
