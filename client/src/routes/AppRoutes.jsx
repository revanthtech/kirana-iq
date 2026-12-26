import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import ProductsPage from '../pages/ProductsPage.jsx';
import SuppliersPage from '../pages/SuppliersPage.jsx';
import InventoryPage from '../pages/InventoryPage.jsx';
import PurchasesPage from '../pages/PurchasesPage.jsx';
import BillingPage from '../pages/BillingPage.jsx';
import AlertsPage from '../pages/AlertsPage.jsx';
import ExpiryIntelligencePage from '../pages/ExpiryIntelligencePage.jsx';
import SalesAnalyticsPage from '../pages/SalesAnalyticsPage.jsx';
import ModulePlaceholderPage from '../pages/ModulePlaceholderPage.jsx';
import LoginPage from '../pages/auth/LoginPage.jsx';
import RegisterPage from '../pages/auth/RegisterPage.jsx';
import { LoadingState } from '../components/ui/Feedback.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { NAV_ITEMS } from '../config/navigation.js';

const placeholderItems = NAV_ITEMS.filter((item) => !item.implemented);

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
  );
}
