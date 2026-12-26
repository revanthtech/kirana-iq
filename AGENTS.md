# KiranaIQ — Instructions for AI Coding Agents & IDEs

Follow these rules on **every** task in this repository.

## 1. Before Making Any Changes

1. **Read project memory first:**
   - `PROJECT_CONTEXT.md` (architecture, stack, folder layout, DB rules, commands)
   - `PROJECT_STATUS.md` (what is actually implemented, verified results, known issues)
   - `TASK_TRACKER.md` (current phase tasks and what is pending)
2. **Inspect existing implementation before changing it:** Read the actual files you plan to touch (and their callers/tests) instead of assuming structure or duplicating utilities.
3. **Confirm scope:** Stay strictly within the requested phase/task. Do **not** jump ahead into future phases or introduce unrequested features, dependencies, or multi-tenancy complexity.

## 2. Engineering Standards

- **Preserve working features:** Never break or rewrite working code unnecessarily. Make targeted, minimal edits.
- **Keep architecture clean:**
  - Frontend (`client/`) displays data and captures workflows; no core inventory/billing math in React.
  - Backend (`server/`) enforces `routes → middleware → controllers → services → repositories → @libsql/client`.
  - Keep database access async and parameterized inside `repositories/`.
  - Keep deterministic business logic inside `services/`.
- **Respect core database invariants (`docs/DATABASE_DESIGN.md`):**
  - Never collapse batch expiry dates or quantities onto `products`.
  - Always link `sale_items` to the exact `batch_id` deducted (FEFO splitting when spanning batches).
  - Never mutate `batches.remaining_qty` without writing a matching `stock_movements` audit row in the same transaction.
  - Keep `stockout_events` strictly separate from `sales`/`sale_items`.
  - Keep money in integer paise.
- **Security & secrets:** Never hardcode credentials, tokens, or API keys. Never commit `.env` files. Only expose `VITE_`-prefixed public values to `client/`.
- **No fake completed features:** Do not stub out fake metrics, mock dashboards, or claim planned features are implemented.
- **Windows PowerShell note:** Use `npm.cmd` when `npm.ps1` is blocked by execution policy.

## 3. Testing & Verification

- **Test all changes:** Run relevant builds, server checks, and automated tests after modifying code.
  - Backend health check when touching `server/` (verify `/api/health` returns `200` and errors return expected JSON status).
  - Frontend build (`npm run build:client` / `npm.cmd --prefix client run build`) when touching `client/`.
  - Unit/integration tests as they are introduced in Phase 1+.
- **Report actual results:** Always record exact commands run, status codes, build outputs, and failures — never fabricate or skip reporting failed checks.

## 4. After Completing Every Phase or Milestone

Update the project memory and docs to match reality:
1. `PROJECT_STATUS.md` — current phase, implemented vs. pending features, latest actual test results, known/unresolved issues, next phase.
2. `TASK_TRACKER.md` — mark completed tasks `[x]`, add newly discovered tasks or blockers.
3. `DEVELOPMENT_LOG.md` — append a dated entry summarizing goal, key decisions, actual test results, and follow-ups.
4. `CHANGELOG.md` — record notable added/changed/fixed items under the version or `[Unreleased]`.
5. `PROJECT_CONTEXT.md` — update only when architecture, dependencies, folder layout, DB schema, or commands change.
6. Update relevant `docs/*.md` files if designs or contracts evolve.
