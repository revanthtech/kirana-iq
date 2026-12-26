import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  fetchCurrentUser,
  loginUser,
  registerUser,
  logoutUser,
  setUnauthorizedHandler,
} from '../services/apiClient.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [authState, setAuthState] = useState({
    status: 'loading', // 'loading' | 'authenticated' | 'unauthenticated'
    user: null,
    store: null,
  });

  const clearSession = useCallback(() => {
    setAuthState({
      status: 'unauthenticated',
      user: null,
      store: null,
    });
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const data = await fetchCurrentUser();
      setAuthState({
        status: 'authenticated',
        user: data.user,
        store: data.store,
      });
    } catch {
      clearSession();
    }
  }, [clearSession]);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    refreshSession();
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [clearSession, refreshSession]);

  const login = useCallback(async (credentials) => {
    const data = await loginUser(credentials);
    setAuthState({
      status: 'authenticated',
      user: data.user,
      store: data.store,
    });
    return data;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await registerUser(payload);
    setAuthState({
      status: 'authenticated',
      user: data.user,
      store: data.store,
    });
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const canManageCatalog =
    authState.user?.role === 'owner' || authState.user?.role === 'manager';

  return (
    <AuthContext.Provider
      value={{
        ...authState,
        canManageCatalog,
        login,
        register,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return context;
}
