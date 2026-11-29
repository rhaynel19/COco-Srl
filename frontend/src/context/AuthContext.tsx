import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../api/client';
import { SystemConfig, User } from '../types';

interface AuthContextValue {
  user: User | null;
  config: SystemConfig;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshConfig: () => Promise<void>;
}

const DEFAULT_CONFIG: SystemConfig = {
  companyName: 'CoCo S.R.L.',
  taxRate: 18,
  currencySymbol: 'RD$',
  invoicePrefix: 'FAC',
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<SystemConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }

    apiRequest<{ user: User; config: SystemConfig }>('/auth/me')
      .then((res) => {
        setUser(res.user);
        setConfig(res.config);
      })
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{
      token: string;
      user: User;
      config: SystemConfig;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    setConfig(res.config);
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
  };

  const refreshConfig = async () => {
    const res = await apiRequest<{ config: SystemConfig }>('/auth/config');
    setConfig(res.config);
  };

  return (
    <AuthContext.Provider
      value={{ user, config, loading, login, logout, refreshConfig }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
