# KiranaIQ — Feature Roadmap

> **Current status:** Phase 0 (Project Foundation) complete. All features below are planned for Phases 1–7.

## Phase 1 — Core Data & Auth Foundation
- Turso/libSQL connection helper, schema migration runner, and seed script.
- Single-store bootstrap (`stores` + initial `owner` user).
- Authentication basics (hashed passwords, session/JWT strategy).
- Product catalog CRUD (SKU, barcode, category, unit, MRP, selling price, reorder level, perishable flag).
- Supplier management CRUD (including lead time days).

## Phase 2 — Batch Inventory & Purchases
- Purchase receiving workflow (`purchases` + `purchase_items`).
- Automatic creation of `batches` with expiry date and initial quantity.
- Auditable `stock_movements` entries for opening stock, receipts, write-offs, and manual adjustments.
- Inventory view showing product total stock alongside expandable batch-level expiry breakdown.

## Phase 3 — Billing (POS) & FEFO Deduction
- Fast, responsive billing screen for laptop/tablet.
- Multi-product cart with live total/discount calculation (validated server-side).
- Transactional FEFO (First-Expired, First-Out) batch deduction creating linked `sale_items` and `stock_movements`.
- Bill history and basic receipt view.

## Phase 4 — Stockouts & Intelligence Engine
- Quick stockout/missed-demand logging (`stockout_events`) distinct from sales.
- Backend services computing:
  - Daily/weekly sales velocity per product.
  - Days-of-stock remaining.
  - Expiry risk score (batch remaining qty vs. velocity before expiry).
  - Reorder recommendation quantities factoring lead time and missed demand.
- Persistent `alerts` and shopkeeper `alert_actions` tracking.

## Phase 5 — Dashboards, Trends & Barcode Scanning
- Executive dashboard with clear semantic status indicators (Healthy, Low Stock, Expiring Soon, Expired, Out of Stock).
- Recharts visualizations: sales trends, category breakdown, expiry exposure, and stockout frequency.
- Browser camera-based barcode scanning for quick product lookup, receiving, and billing.

## Phase 6 — Gemini AI Assistant
- Natural-language explanations for alerts and daily store briefings powered by Gemini API.
- Grounded strictly in deterministic backend metrics (`metrics_snapshot_json`) — no invented numbers.
- Actionable phrasing tailored to small Indian retail workflows.

## Phase 7 — Testing, Hardening & Deployment
- Comprehensive automated unit, integration, and UI smoke tests.
- Error boundary polish, loading/empty states, and security review.
- Demo data rehearsal and production deployment on Render + Turso.

## Future Horizon (Post-v1 SaaS)
- Multi-store switching & consolidated reporting (leveraging existing `store_id` columns).
- Role-based access for cashiers/managers.
- GST invoice formatting and WhatsApp/SMS alert digests.
- Automated supplier purchase order exports.
