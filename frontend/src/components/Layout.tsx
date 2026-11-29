import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Wallet,
  FileBarChart2,
  Settings,
  LogOut,
  Menu,
  X,
  Database,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../utils/format';

interface LayoutProps {
  hasDemoData: boolean;
}

export function Layout({ hasDemoData }: LayoutProps) {
  const { user, config, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const navItems = [
    { to: '/', label: 'Dashboard Ejecutivo', icon: LayoutDashboard },
    { to: '/inventario', label: 'Productos e Inventario', icon: Package },
    { to: '/ventas', label: 'Registro de Ventas', icon: ShoppingCart },
    { to: '/finanzas', label: 'Ingresos y Gastos', icon: Wallet },
    { to: '/reportes', label: 'Reportes', icon: FileBarChart2 },
    ...(user?.role === 'ADMIN'
      ? [{ to: '/configuracion', label: 'Administración y Demo', icon: Settings }]
      : []),
  ];

  const pageTitle =
    navItems.find((item) => item.to === location.pathname)?.label ||
    'Panel de Control';

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0B1120] text-slate-200">
      {/* Brand header */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-slate-950 font-bold shadow-lg shadow-emerald-500/20">
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
              <path d="M12 3L22 20H2L12 3zm0 5.2L6.8 17.5h10.4L12 8.2z" />
            </svg>
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">
              {config.companyName}
            </div>
            <div className="text-[11px] font-medium tracking-wider text-emerald-400">
              Trin∆lize ERP
            </div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border border-transparent'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* User Footer */}
      <div className="border-t border-slate-800/80 p-4 space-y-3">
        <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2.5">
          <div className="text-xs font-semibold text-white truncate">
            {user?.name}
          </div>
          <div className="text-[11px] text-slate-400 truncate">{user?.email}</div>
          <span className="mt-1.5 inline-block rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-400">
            {ROLE_LABELS[user?.role || ''] || user?.role}
          </span>
        </div>
        <button
          onClick={logout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/95 backdrop-blur px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Abrir menú"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                {pageTitle}
              </h1>
              <p className="text-xs text-slate-500 hidden sm:block">
                Sistema Integral Financiero y de Inventario · {config.companyName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {hasDemoData && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                <Database className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Datos Demo Ficticios Activos</span>
                <span className="sm:hidden">Demo</span>
              </span>
            )}
            <span className="hidden md:inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
              Impuesto base: {config.taxRate}%
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
