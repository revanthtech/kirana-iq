# KiranaIQ — Testing Strategy

## 1. Guiding Principles

- Test **business invariants** rigorously — especially batch deductions, negative-stock prevention, audit trail completeness, and separation of stockouts from sales.
- Keep unit tests fast and isolated by testing `services/` independently of Express and live Turso networks.
- Use a disposable local libSQL file (`file:./test.db`) or in-memory libSQL database for repository/integration tests.
- Run tests in CI before deploying to Render.

## 2. Testing Pyramid

| Layer | Scope | Tooling (planned) | Priority |
| --- | --- | --- | --- |
| **Unit tests** | Pure domain calculations (FEFO selection, expiry risk, sales velocity, reorder math) | Node built-in test runner (`node --test`) or Vitest | High |
| **Integration tests** | Express routes + controllers + repositories against a temp libSQL DB | `node --test` + Supertest (added in Phase 1) | High |
| **Frontend build & component checks** | Vite build succeeds; critical forms/tables render cleanly | `npm run build` + React Testing Library (later) | Medium |
| **Manual / E2E smoke tests** | Key shopkeeper flows (receive stock → sell across batches → log stockout → review alert) | Checklist / Playwright (later) | Medium |

## 3. Critical Test Scenarios (Future Phases)

### Batch & FEFO Integrity
- Selling fewer units than the earliest-expiring batch deducts only from that batch.
- Selling more units than the earliest batch splits deduction across multiple batches in expiry order, creating one `sale_items` row per batch.
- Expired batches are excluded from normal FEFO sale deduction.
- Attempting to sell more than total sellable stock fails atomically with no partial batch mutations.

### Stock Audit Ledger
- Every purchase receipt, sale deduction, expiry write-off, and manual adjustment creates exactly one matching `stock_movements` row per affected batch.
- Sum of `stock_movements.quantity_delta` for a batch always equals `batches.remaining_qty`.

### Stockout Separation
- Logging a `stockout_events` row never increments revenue, sales count, or `sale_items`.
- Reorder intelligence recognizes missed demand separately from historical fulfilled sales.

### Alerts & AI Grounding
- Alerts persist `metrics_snapshot_json` matching the exact deterministic calculation.
- Gemini API failure degrades gracefully to the deterministic `explanation` text without breaking the dashboard.

## 4. Phase 0 Verification Performed

In Phase 0, we verify:
1. Clean install of backend (`server/`) and frontend (`client/`) dependencies.
2. Express backend starts cleanly and `GET /api/health` returns HTTP `200` with expected JSON payload.
3. Unknown API route returns HTTP `404` JSON error.
4. Frontend Vite production build completes cleanly (`client/dist/`).
