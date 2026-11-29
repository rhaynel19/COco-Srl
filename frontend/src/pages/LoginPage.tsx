import React, { useEffect, useRef, useState } from 'react';
import { Lock, Mail, ArrowRight, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const DEMO_ACCOUNTS = [
  {
    label: 'Administrador',
    email: 'admin@cocosrl.do',
    pass: 'Admin123!',
    desc: 'Acceso total, anulaciones y configuración',
  },
  {
    label: 'Operador',
    email: 'operador@cocosrl.do',
    pass: 'Operador123!',
    desc: 'Ventas, inventario, ingresos y gastos',
  },
  {
    label: 'Consulta',
    email: 'consulta@cocosrl.do',
    pass: 'Consulta123!',
    desc: 'Solo lectura de dashboard y reportes',
  },
];

export function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const autoLoginStarted = useRef(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(email, password);
      showToast('success', 'Sesión iniciada correctamente.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Error al iniciar sesión.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = async (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setSubmitting(true);
    try {
      await login(demoEmail, demoPass);
      showToast('success', 'Sesión de demostración iniciada.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'No se pudo iniciar sesión.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (autoLoginStarted.current) return;

    const demoRole = new URLSearchParams(window.location.search).get('demo');
    const demoAccount = DEMO_ACCOUNTS.find((account) =>
      account.label.toLocaleLowerCase('es').startsWith(demoRole?.toLocaleLowerCase('es') ?? '')
    );

    if (demoAccount) {
      autoLoginStarted.current = true;
      void quickFill(demoAccount.email, demoAccount.pass);
    }
  }, []);

  return (
    <div className="min-h-screen bg-[#0B1120] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        {/* Brand */}
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-slate-950 shadow-xl shadow-emerald-500/20">
            <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current">
              <path d="M12 3L22 20H2L12 3zm0 5.2L6.8 17.5h10.4L12 8.2z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            CoCo S.R.L.
          </h1>
          <p className="text-sm text-slate-400">
            Plataforma de Control Financiero e Inventario ·{' '}
            <span className="text-emerald-400 font-semibold">Trin∆lize</span>
          </p>
        </div>

        {/* Form Card */}
        <div className="rounded-2xl bg-white p-6 sm:p-8 shadow-2xl border border-slate-200">
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="label-field">Correo electrónico</label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="usuario@cocosrl.do"
                  className="input-field pl-9"
                />
              </div>
            </div>

            <div>
              <label className="label-field">Contraseña</label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field pl-9"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-2.5"
            >
              {submitting ? 'Verificando...' : 'Ingresar al sistema'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Demo Accounts Helper */}
          <div className="mt-6 pt-5 border-t border-slate-200">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-3">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Acceso rápido de demostración (por rol)
            </div>
            <div className="grid grid-cols-1 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => quickFill(acc.email, acc.pass)}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:border-emerald-400 hover:bg-emerald-50/50 transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      {acc.label}
                    </div>
                    <div className="text-[11px] text-slate-500">{acc.desc}</div>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-700">
                    Entrar →
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
