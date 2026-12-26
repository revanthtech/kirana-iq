import { Outlet, NavLink } from 'react-router-dom';
import { LayoutDashboard, Boxes, ReceiptText, AlertTriangle, Sparkles, Store } from 'lucide-react';

const navItems = [
  { to: '/', label: 'Foundation', icon: LayoutDashboard, active: true },
  { to: '/planned/inventory', label: 'Inventory & Batches', icon: Boxes, active: false },
  { to: '/planned/billing', label: 'Billing (POS)', icon: ReceiptText, active: false },
  { to: '/planned/alerts', label: 'Alerts & Reorder', icon: AlertTriangle, active: false },
  { to: '/planned/assistant', label: 'AI Assistant', icon: Sparkles, active: false },
];

export default function AppLayout() {
  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 text-slate-900">
      <aside className="w-full md:w-64 bg-white border-b md:border-b-0 md:border-r border-slate-200 flex-shrink-0">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight leading-tight">KiranaIQ</h1>
            <p className="text-xs text-slate-500">Inventory Intelligence</p>
          </div>
        </div>

        <nav className="p-3 flex md:flex-col gap-1 overflow-x-auto">
          {navItems.map(({ to, label, icon: Icon, active }) =>
            active ? (
              <NavLink
                key={to}
                to={to}
                end
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 flex-shrink-0" />
                <span>{label}</span>
              </NavLink>
            ) : (
              <span
                key={to}
                title="Planned for a future phase"
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm text-slate-400 whitespace-nowrap cursor-default"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 flex-shrink-0" />
                  <span>{label}</span>
                </span>
                <span className="hidden md:inline text-[10px] font-medium uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                  Soon
                </span>
              </span>
            )
          )}
        </nav>
      </aside>

      <main className="flex-1 min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Phase 0 — Project Foundation</h2>
            <p className="text-xs text-slate-500">
              Single-store architecture scaffold ready for Phase 1 review
            </p>
          </div>
          <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
            v0.1.0
          </span>
        </header>

        <div className="p-6 max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
