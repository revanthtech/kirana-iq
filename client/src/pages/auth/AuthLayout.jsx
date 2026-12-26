import { Link } from 'react-router-dom';
import { Store, ShieldCheck, CalendarClock, TrendingUp, PackageCheck } from 'lucide-react';

const HIGHLIGHTS = [
  {
    icon: CalendarClock,
    title: 'Batch-level expiry visibility',
    text: 'Track individual lot expiry dates and remaining quantities so perishable stock never slips by unnoticed.',
  },
  {
    icon: TrendingUp,
    title: 'Velocity & missed demand',
    text: 'Separate actual sales from customer stockout requests to understand real store demand.',
  },
  {
    icon: PackageCheck,
    title: 'Explainable reorder actions',
    text: 'Connect shelf life, stock availability, and supplier lead time into clear purchasing decisions.',
  },
];

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left branding panel (desktop) */}
      <div className="hidden lg:flex lg:w-[46%] xl:w-[44%] bg-slate-900 text-white p-10 xl:p-14 flex-col justify-between">
        <div>
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-lg font-semibold tracking-tight leading-tight">
                KiranaIQ
              </span>
              <span className="block text-xs text-slate-400">
                Supermarket Inventory Intelligence
              </span>
            </div>
          </Link>

          <div className="mt-14 max-w-md">
            <h1 className="text-3xl font-semibold tracking-tight leading-snug text-white">
              Smarter stock, fewer expiries, clearer purchasing decisions.
            </h1>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed">
              Built for small supermarkets and kirana stores in India to connect expiry risk,
              sales velocity, stock availability, missed demand, and reorder planning.
            </p>
          </div>

          <div className="mt-10 space-y-5 max-w-md">
            {HIGHLIGHTS.map(({ icon: Icon, title: itemTitle, text }) => (
              <div key={itemTitle} className="flex items-start gap-3.5">
                <div className="h-9 w-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-emerald-400 flex-shrink-0">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-medium text-white">{itemTitle}</h2>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-8 border-t border-slate-800 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400 flex-shrink-0" />
          <span>Single-store v1 workspace • Multi-store ready architecture</span>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex flex-col justify-center items-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <Link to="/" className="lg:hidden inline-flex items-center gap-2.5 mb-8">
            <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-semibold text-slate-900 leading-tight">
                KiranaIQ
              </span>
              <span className="block text-xs text-slate-500">
                Inventory Intelligence
              </span>
            </div>
          </Link>

          <div className="bg-white border border-slate-200 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h2>
              {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
            </div>
            {children}
          </div>

          {footer && <div className="mt-5 text-center text-sm text-slate-600">{footer}</div>}

          <div className="mt-4 text-center">
            <Link
              to="/"
              className="text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
            >
              ← Return to Dashboard preview
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
