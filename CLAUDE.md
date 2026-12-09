# CLAUDE.md

Context for every Claude Code session in this repo.

The owner is Destine, a QA analyst in the Philippines. Answer in English with light Taglish, same as the owner.
No em dashes, ever, in replies or in files. Use commas, colons or parentheses.

## What this is

`dester verify` is the public, open source tool of the dester QA method. It audits a test run and reports which
Passes are proven. The dester skills (the private playbook) live in a separate private repo: never copy skill
prompts, templates or client material into this repo.

## Rules for working here

- This repo is PUBLIC. Never commit secrets, `.env` files, real test runs, real evidence, screenshots, Trust
  Reports from real systems, or anything from a client or employer. Demo data is fictional only.
- No AI and no network in the core (`src/`). Same file in, same answer out. `src/verify.mjs` stays pure (no `fs`)
  so the browser version can reuse it.
- Zero runtime dependencies. Node 18+. Must work on Windows (Destine's machine) and Linux.
- Every change to a check needs a test in `test/`. Run `npm test`.
- Be strict and honest. Report what you actually ran, with real output. Untested means "not verified".
- Do not commit or push unless asked. Before any commit, scan for secrets, real emails, client names and em dashes,
  and show the result first.
- Bump `version` in `package.json` when behavior changes.
