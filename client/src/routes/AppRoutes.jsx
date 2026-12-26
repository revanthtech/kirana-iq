import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout.jsx';
import { LoadingState } from '../components/ui/Feedback.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { NAV_ITEMS } from '../config/navigation.js';

// Route-level code splitting keeps the initial JS bundle small and lazy-loads Recharts/ZXing.
const DashboardPage = lazy(() => import('../pages/DashboardPage.jsx'));
const ProductsPage = lazy(() => import('../pages/ProductsPage.jsx'));
const SuppliersPage = lazy(() => import('../pages/SuppliersPage.jsx'));
const InventoryPage = lazy(() => import('../pages/InventoryPage.jsx'));
const PurchasesPage = lazy(() => import('../pages/PurchasesPage.jsx'));
const BillingPage = lazy(() => import('../pages/BillingPage.jsx'));
const AlertsPage = lazy(() => import('../pages/AlertsPage.jsx'));
const ExpiryIntelligencePage = lazy(() => import('../pages/ExpiryIntelligencePage.jsx'));
const SalesAnalyticsPage = lazy(() => import('../pages/SalesAnalyticsPage.jsx'));
const AiAssistantPage = lazy(() => import('../pages/AiAssistantPage.jsx'));
const ModulePlaceholderPage = lazy(() => import('../pages/ModulePlaceholderPage.jsx'));
const LoginPage = lazy(() => import('../pages/auth/LoginPage.jsx'));
const RegisterPage = lazy(() => import('../pages/auth/RegisterPage.jsx'));

const placeholderItems = NAV_ITEMS.filter((item) => !item.implemented);

function RouteFallback() {
  return (
    <div className="py-16 flex items-center justify-center">
      <LoadingState label="Loading page..." />
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <LoadingState label="Checking your session..." />
      </div>
    );
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return children;
}

function GuestOnlyRoute({ children }) {
  const { status } = useAuth();

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <LoadingState label="Loading workspace..." />
      </div>
    );
  }

  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
  }

  return children;
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        {/* Guest-only auth pages */}
        <Route
          path="/login"
          element={
            <GuestOnlyRoute>
              <LoginPage />
            </GuestOnlyRoute>
          }
        />
        <Route
          path="/register"
          element={
            <GuestOnlyRoute>
              <RegisterPage />
            </GuestOnlyRoute>
          }
        />

        {/* Protected application shell */}
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<DashboardPage />} />
          <Route path="/dashboard" element={<Navigate to="/" replace />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/suppliers" element={<SuppliersPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/purchases" element={<PurchasesPage />} />
          <Route path="/billing" element={<BillingPage />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route path="/expiry-intelligence" element={<ExpiryIntelligencePage />} />
          <Route path="/sales-analytics" element={<SalesAnalyticsPage />} />
          <Route path="/ai-assistant" element={<AiAssistantPage />} />
          {placeholderItems.map((item) => (
            <Route
              key={item.key}
              path={item.to}
              element={<ModulePlaceholderPage moduleItem={item} />}
            />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
