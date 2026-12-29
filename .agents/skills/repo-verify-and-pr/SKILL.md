---
name: repo-verify-and-pr
description: >-
  Run local environment setup, full CI verification (glossary sync, Bun unit tests,
  zitejs typecheck, Vite builds), and GitHub pull request creation/CI checks for
  sf-rat-activity-sewer-baiting. Use when installing dependencies, debugging test or
  typecheck failures, verifying a branch before opening a PR, or checking PR status.
---

# Repo Verification & Pull Request Workflow

Use this runbook to match GitHub Actions (`Test` workflow) locally and avoid known
tooling and GitHub CLI pitfalls in this repository. Read `context/working-rules.md` first.

## 1. Environment & Tooling Versions

Run the pinned installer from `.agents/environment.json` whenever dependencies or
toolchains are missing or out of date:

```bash
bash -e -c -- "$(jq -r '.install' .agents/environment.json)"
```

Key requirements (and why):
- **`npm ci --legacy-peer-deps --no-audit --no-fund`**: Plain `npm ci` fails with
  `ERESOLVE` due to `react@19.3.0` vs `react-day-picker@8.10.1`.
- **`@typescript/native-preview@7.0.0-dev.20260707.2`** (`tsgo`): Without `tsgo` on
  `PATH`, `npm run typecheck` (`zitejs check`) exits with code `3`.
- **`bun@1.3.14`**: Older Bun (e.g., `1.2.14`) lacks `DecompressionStream` needed by
  `xlsx-reader` and map-tile tests. Confirm `bun --version` prints `1.3.14`.

## 2. Pre-PR Verification Checklist

Run these commands from the repository root before pushing a PR:

1. **Glossary sync** (fails CI if `CONTEXT.md` and `context/glossary.md` differ):
   ```bash
   cmp CONTEXT.md context/glossary.md
   ```
   If you edited `CONTEXT.md`, sync with `cp CONTEXT.md context/glossary.md`.
2. **Unit tests** (exact CI scope):
   ```bash
   bun test apps automations packages
   ```
   For fast local iteration on current `git diff`, `npm run test:affected` is also available.
   It passes without running any tests when `.codegraph/`, `codegraph` or `bun` is missing, so
   always run the full command above before a PR.
3. **Copy to Zite script tests**:
   ```bash
   node --test .github/scripts/copy-to-zite.test.mjs
   ```
4. **Type check** (all apps and automations):
   ```bash
   npm run typecheck
   ```
5. **Production build** (same loop as CI, which skips `apps/sf-rat-activity-survey`, old code with
   no live app):
   ```bash
   (for dir in apps/*/ automations/*/; do
     [ "$dir" = apps/sf-rat-activity-survey/ ] && continue
     (cd "$dir" && npx vite build) || { echo "build failed: $dir" >&2; exit 1; }
   done)
   ```

## 3. Opening & Checking a Pull Request

In Claude Code cloud sessions only `gh api` works; `gh pr` and `gh run` are refused. Use these instead:

```bash
gh api repos/ohdaveed/sf-rat-activity-sewer-baiting/pulls \
  -f base=main -f head=<branch> -f title="..." -f body="..."
gh api "repos/ohdaveed/sf-rat-activity-sewer-baiting/actions/runs?branch=<branch>&per_page=5" \
  --jq '.workflow_runs[] | {id, name, status, conclusion, created_at}'
```

1. Push the feature branch and pass `--base` and `--head` explicitly (avoids `gh pr create`
   aborting when upstream tracking was just set):
   ```bash
   git push -u origin <branch>
   gh pr create --base main --head <branch> --title "..." --body "..."
   ```
2. **Check CI status via workflow runs**, not `statusCheckRollup` or `check-runs`
   (the remote GitHub App token returns `HTTP 403 Resource not accessible by integration`
   on Checks API queries):
   ```bash
   gh run list -R ohdaveed/sf-rat-activity-sewer-baiting --branch <branch> --limit 5 \
     --json databaseId,workflowName,status,conclusion,event,createdAt
   ```
3. **Check automated review comments** before calling the PR ready:
   ```bash
   gh api repos/ohdaveed/sf-rat-activity-sewer-baiting/pulls/<number>/comments \
     --jq '.[] | {id, path, line, user: .user.login, body}'
   ```
4. **Never merge, copy unmerged code to Zite, or publish** without an explicit separate approval
   from David for each step (`context/working-rules.md`).
