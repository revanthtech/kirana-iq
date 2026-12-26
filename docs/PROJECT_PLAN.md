# KiranaIQ — Project Plan

## 1. Executive Summary

**KiranaIQ** is an AI-powered supermarket inventory intelligence platform built for small supermarkets and kirana stores in India. Beyond basic billing and stock counting, KiranaIQ connects five signals that shopkeepers currently track informally (or miss entirely):

1. **Expiry risk** — batch-level shelf-life tracking (FEFO visibility).
2. **Sales velocity** — how fast each SKU actually sells.
3. **Stock availability** — current sellable quantity across active batches.
4. **Missed demand** — customer requests that could not be fulfilled due to stockouts.
5. **Purchasing recommendations** — explainable reorder quantities and urgency backed by data.

Every recommendation should answer **what action to take** and **why** in plain, practical language a shopkeeper can act on immediately.

## 2. Target Users & Context

- **Primary persona:** Independent kirana store owner or small supermarket manager in India (single store, laptop or tablet at the billing counter).
- **Operational constraints:** Fast-moving FMCG items, mixed shelf lives (dairy/bakery vs. staples), frequent small restocks from local distributors, barcode-labeled and occasional loose/unlabeled items.
- **Commercial path:** Built as a final-year engineering portfolio project with clean foundations that can evolve into a lightweight SaaS product.

## 3. Scope & Core Principles

### Initial Version (v1)
- Single-store operation (data model prepared for future multi-store via `store_id`).
- Clean separation between React frontend (`client/`) and modular Express backend (`server/`).
- Async Turso/libSQL persistence via `@libsql/client`.
- Server-side business calculations — the frontend presents data and captures workflows; it does not own inventory math.
- Auditability by default — every stock quantity mutation is backed by a `stock_movements` record.

### Out of Scope for Phase 0
- Billing/POS workflows
- Inventory/FEFO deduction algorithms
- Alert scoring and reorder calculations
- Barcode scanning UI/logic
- Gemini AI integration
- Authentication/RBAC implementation
- Multi-tenant store switching

## 4. Phased Delivery Approach

| Phase | Focus | Key Exit Criteria |
| --- | --- | --- |
| **Phase 0** | Project foundation, architecture & docs | Monorepo scaffold, health API, buildable React shell, complete design docs |
| **Phase 1** | Database schema, auth & core master data | Turso/libSQL migrations, store/user/product/supplier CRUD, seed script |
| **Phase 2** | Batch inventory, purchases & stock ledger | Purchase receiving creates batches + `stock_movements`, expiry status views |
| **Phase 3** | Billing (POS) & FEFO batch deduction | Multi-item sales deduct from specific batches atomically + audit trail |
| **Phase 4** | Stockout logging, velocity & intelligence engine | Missed demand capture, expiry risk + reorder recommendations, alert actions |
| **Phase 5** | Dashboards, analytics & barcode scanning | Recharts trend views, camera barcode scan for quick lookup/billing |
| **Phase 6** | Gemini AI explanations & polish | Explainable natural-language summaries grounded in backend metrics |
| **Phase 7** | Hardening, testing & deployment | End-to-end verification, Render deployment, demo dataset rehearsal |

## 5. Design Direction

- **Tone:** Modern, trustworthy retail SaaS — calm, high-contrast, uncluttered.
- **Layout:** Responsive for laptop (`1280px+`) and tablet (`768px–1024px`).
- **Indicators:** Clear semantic status badges (Healthy, Low Stock, Expiring Soon, Expired, Out of Stock).
- **Workflows:** Few clicks from alert → reason → action (e.g., discount, stop reorder, reorder now).
- **Restraint:** Avoid unnecessary animations, decorative charts, or dense jargon.

## 6. Key Risks & Mitigations

| Risk | Mitigation |
| --- | --- |
| Inventory drift between batches and sales | Enforce transactional batch deductions + append-only `stock_movements` ledger |
| Stockouts confused with zero demand | Store missed requests in `stockout_events`, separate from `sales`/`sale_items` |
| AI hallucinating stock numbers | Compute all metrics deterministically in backend services; pass structured facts to Gemini for explanation only |
| Premature multi-tenancy complexity | Scope initial app to a single default store while retaining `store_id` columns for future expansion |
| Camera barcode reliability across devices | Treat barcode scan as an accelerator alongside manual search/SKU entry |
