import { Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import ModulePlaceholderPage from '../pages/ModulePlaceholderPage.jsx';
import LoginPage from '../pages/auth/LoginPage.jsx';
import RegisterPage from '../pages/auth/RegisterPage.jsx';
import { NAV_ITEMS } from '../config/navigation.js';

const placeholderItems = NAV_ITEMS.filter((item) => !item.implemented);

export default function AppRoutes() {
  return (
    <Routes>
      {/* Standalone auth UI preview pages */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/* Main application shell */}
      <Route element={<AppLayout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/dashboard" element={<Navigate to="/" replace />} />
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
