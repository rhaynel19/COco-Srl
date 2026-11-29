import React, { useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2, Save } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { SystemConfig, User } from '../types';
import { Modal } from '../components/Modal';

export function AdminPage() {
  const { config, refreshConfig } = useAuth();
  const { showToast } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [formConfig, setFormConfig] = useState<SystemConfig>(config);
  const [demo, setDemo] = useState({ hasDemoData: false, counts: { products: 0, sales: 0, transactions: 0 } });
  const [open, setOpen] = useState(false);
  const [userForm, setUserForm] = useState({ name: '', email: '', password: '', role: 'OPERATOR' });

  useEffect(() => { setFormConfig(config); }, [config]);

  const load = async () => {
    try {
      const [userRes, demoRes] = await Promise.all([
        apiRequest<{ users: User[] }>('/auth/users'),
        apiRequest<typeof demo>('/demo/status'),
      ]);
      setUsers(userRes.users);
      setDemo(demoRes);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Error al cargar administración.');
    }
  };

  useEffect(() => { load(); }, []);

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/auth/config', { method: 'PATCH', body: JSON.stringify(formConfig) });
      await refreshConfig();
      showToast('success', 'Configuración actualizada.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo guardar.');
    }
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/auth/users', { method: 'POST', body: JSON.stringify(userForm) });
      showToast('success', 'Usuario creado.');
      setOpen(false);
      setUserForm({ name: '', email: '', password: '', role: 'OPERATOR' });
      load();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    }
  };

  const toggleUser = async (target: User) => {
    try {
      await apiRequest(`/auth/users/${target.id}`, { method: 'PATCH', body: JSON.stringify({ active: !target.active }) });
      showToast('success', target.active ? 'Usuario desactivado.' : 'Usuario activado.');
      load();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo actualizar el usuario.');
    }
  };

  const resetDemo = async () => {
    try {
      await apiRequest('/demo/reset', { method: 'POST' });
      showToast('success', 'Datos ficticios reiniciados.');
      load();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo reiniciar la demo.');
    }
  };

  const clearDemo = async () => {
    try {
      await apiRequest('/demo', { method: 'DELETE' });
      showToast('success', 'Datos ficticios eliminados.');
      load();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo eliminar la demo.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="card p-5">
          <h2 className="text-lg font-bold text-slate-900">Configuración del sistema</h2>
          <form onSubmit={saveConfig} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className="label-field">Empresa</label><input required value={formConfig.companyName} onChange={(e) => setFormConfig({...formConfig,companyName:e.target.value})} className="input-field" /></div>
            <div><label className="label-field">Impuesto (%)</label><input type="number" min="0" max="100" step="0.01" value={formConfig.taxRate} onChange={(e) => setFormConfig({...formConfig,taxRate:Number(e.target.value)})} className="input-field" /></div>
            <div><label className="label-field">Símbolo monetario</label><input required value={formConfig.currencySymbol} onChange={(e) => setFormConfig({...formConfig,currencySymbol:e.target.value})} className="input-field" /></div>
            <div><label className="label-field">Prefijo factura</label><input required value={formConfig.invoicePrefix} onChange={(e) => setFormConfig({...formConfig,invoicePrefix:e.target.value.toUpperCase()})} className="input-field" /></div>
            <div className="sm:col-span-2 flex justify-end"><button type="submit" className="btn-primary"><Save className="h-4 w-4" /> Guardar configuración</button></div>
          </form>
        </div>

        <div className="card p-5">
          <h2 className="text-lg font-bold text-slate-900">Datos de demostración</h2>
          <p className="mt-2 text-sm text-slate-500">Los datos ficticios están claramente marcados y pueden eliminarse sin afectar operaciones reales.</p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-slate-50 p-3 text-center"><b>{demo.counts.products}</b><div className="text-xs text-slate-500">Productos</div></div>
            <div className="rounded-lg bg-slate-50 p-3 text-center"><b>{demo.counts.sales}</b><div className="text-xs text-slate-500">Ventas</div></div>
            <div className="rounded-lg bg-slate-50 p-3 text-center"><b>{demo.counts.transactions}</b><div className="text-xs text-slate-500">Transacciones</div></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2"><button onClick={resetDemo} className="btn-primary"><RefreshCw className="h-4 w-4" /> Reiniciar datos</button><button onClick={clearDemo} className="btn-danger"><Trash2 className="h-4 w-4" /> Eliminar datos demo</button></div>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between border-b p-5"><div><h2 className="text-lg font-bold text-slate-900">Usuarios y roles</h2><p className="text-sm text-slate-500">Control de acceso al sistema</p></div><button onClick={() => setOpen(true)} className="btn-primary"><Plus className="h-4 w-4" /> Nuevo usuario</button></div>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50"><tr>{['Nombre','Correo','Rol','Estado',''].map((h) => <th key={h} className="px-5 py-3 text-left text-xs uppercase text-slate-500">{h}</th>)}</tr></thead><tbody>{users.map((u) => <tr key={u.id} className="border-t"><td className="px-5 py-3 font-medium">{u.name}</td><td className="px-5 py-3">{u.email}</td><td className="px-5 py-3">{u.role}</td><td className="px-5 py-3"><span className={u.active ? 'text-emerald-700' : 'text-rose-700'}>{u.active ? 'Activo' : 'Inactivo'}</span></td><td className="px-5 py-3 text-right"><button onClick={() => toggleUser(u)} className="btn-secondary">{u.active ? 'Desactivar' : 'Activar'}</button></td></tr>)}</tbody></table></div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Nuevo usuario">
        <form onSubmit={createUser} className="space-y-4">
          <div><label className="label-field">Nombre</label><input required value={userForm.name} onChange={(e) => setUserForm({...userForm,name:e.target.value})} className="input-field" /></div>
          <div><label className="label-field">Correo</label><input type="email" required value={userForm.email} onChange={(e) => setUserForm({...userForm,email:e.target.value})} className="input-field" /></div>
          <div><label className="label-field">Contraseña</label><input type="password" required minLength={6} value={userForm.password} onChange={(e) => setUserForm({...userForm,password:e.target.value})} className="input-field" /></div>
          <div><label className="label-field">Rol</label><select value={userForm.role} onChange={(e) => setUserForm({...userForm,role:e.target.value})} className="input-field"><option value="ADMIN">Administrador</option><option value="OPERATOR">Operador</option><option value="VIEWER">Consulta</option></select></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setOpen(false)} className="btn-secondary">Cancelar</button><button type="submit" className="btn-primary">Crear usuario</button></div>
        </form>
      </Modal>
    </div>
  );
}
