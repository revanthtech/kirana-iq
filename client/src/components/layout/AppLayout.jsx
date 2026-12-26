import { useState, useEffect } from 'react';
import { Outlet, NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { Store, Menu, X, LogOut, UserCircle2 } from 'lucide-react';
import { NAV_ITEMS, NAV_SECTIONS } from '../../config/navigation.js';
import { fetchApiHealth } from '../../services/apiClient.js';
import { useAuth } from '../../context/AuthContext.jsx';
import StatusBadge from '../ui/StatusBadge.jsx';

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [apiStatus, setApiStatus] = useState('checking');
  const [loggingOut, setLoggingOut] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, store, logout } = useAuth();

  const currentItem =
    NAV_ITEMS.find((item) => item.to === location.pathname) || NAV_ITEMS[0];

  const todayLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    fetchApiHealth()
      .then((data) => {
        if (!active) return;
        setApiStatus(data.databaseStatus === 'disconnected' ? 'degraded' : 'online');
      })
      .catch(() => {
        if (active) setApiStatus('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 h-16 border-b border-slate-200 flex items-center justify-between flex-shrink-0">
        <Link to="/" className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center flex-shrink-0">
            <Store className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold tracking-tight text-slate-900 leading-tight">
              KiranaIQ
            </div>
            <div className="text-[11px] text-slate-500 leading-tight truncate">
              Inventory Intelligence
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-slate-100 flex-shrink-0">
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] uppercase tracking-wider font-medium text-slate-400">
              Store Workspace
            </p>
            {store?.isDemo && (
              <span className="text-[10px] font-medium uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                Demo
              </span>
            )}
          </div>
          <p className="text-xs font-semibold text-slate-800 mt-0.5 truncate">
            {store?.name || 'Store'}
          </p>
          <p className="text-[11px] text-slate-500 truncate">{store?.code}</p>
        </div>
      </div>

      <nav
        aria-label="Main navigation"
        className="flex-1 overflow-y-auto px-3 py-3 space-y-5"
      >
        {NAV_SECTIONS.map((section) => {
          const items = NAV_ITEMS.filter((item) => item.section === section);
          return (
            <div key={section}>
              <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {section}
              </p>
              <div className="space-y-0.5">
                {items.map(({ key, label, to, icon: Icon, implemented }) => (
                  <NavLink
                    key={key}
                    to={to}
                    end={to === '/'}
                    className={({ isActive }) =>
                      `group flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`h-4 w-4 flex-shrink-0 ${
                              isActive
                                ? 'text-emerald-600'
                                : 'text-slate-400 group-hover:text-slate-600'
                            }`}
                          />
                          <span className="truncate">{label}</span>
                        </span>
                        {!implemented && (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-slate-300 flex-shrink-0"
                            title="Planned module"
                          />
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 flex-shrink-0 space-y-2">
        <div className="px-2 py-1.5 flex items-center gap-2.5 min-w-0">
          <UserCircle2 className="h-8 w-8 text-slate-400 flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-800 truncate">{user?.name}</p>
            <p className="text-[11px] text-slate-500 capitalize truncate">
              {user?.role} • {user?.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>{loggingOut ? 'Signing out...' : 'Sign out'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:flex-shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile / tablet slide-over sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-72 max-w-[85vw] h-full shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate leading-tight">
                {currentItem.label}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 truncate">
                {todayLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-shrink-0">
            <StatusBadge
              variant={
                apiStatus === 'online'
                  ? 'success'
                  : apiStatus === 'degraded'
                  ? 'warning'
                  : apiStatus === 'offline'
                  ? 'danger'
                  : 'neutral'
              }
              dot
            >
              {apiStatus === 'online'
                ? 'API Online'
                : apiStatus === 'degraded'
                ? 'DB Disconnected'
                : apiStatus === 'offline'
                ? 'API Offline'
                : 'Checking API'}
            </StatusBadge>
            <span className="hidden md:inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 capitalize">
              {user?.role}
            </span>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
