import React, { useEffect, useState } from 'react';
import { Plus, Search, Ban } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { FinancialCategory, FinancialTransaction } from '../types';
import { formatMoney } from '../utils/format';
import { Modal } from '../components/Modal';

export function FinancePage() {
  const { user, config } = useAuth();
  const { showToast } = useToast();
  const [rows, setRows] = useState<FinancialTransaction[]>([]);
  const [categories, setCategories] = useState<FinancialCategory[]>([]);
  const [q, setQ] = useState('');
  const [type, setType] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<FinancialTransaction | null>(null);
  const [summary, setSummary] = useState({ totalIncome: 0, totalOperatingExpenses: 0, netCashOperating: 0 });
  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    type: 'EXPENSE',
    categoryId: '',
    description: '',
    amount: '',
    paymentMethod: 'CASH',
    reference: '',
  });
  const [categoryForm, setCategoryForm] = useState({ name: '', type: 'EXPENSE' });
  const [voidReason, setVoidReason] = useState('');

  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR';

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ q, type, status, pageSize: '100' });
      const [txRes, catRes] = await Promise.all([
        apiRequest<{ transactions: FinancialTransaction[]; summary: typeof summary }>(`/finance/transactions?${qs}`),
        apiRequest<{ categories: FinancialCategory[] }>('/finance/categories'),
      ]);
      setRows(txRes.transactions);
      setSummary(txRes.summary);
      setCategories(catRes.categories);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Error al cargar finanzas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [q, type, status]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/finance/transactions', {
        method: 'POST',
        body: JSON.stringify({ ...form, amount: Number(form.amount), confirmNotDuplicate: true }),
      });
      showToast('success', 'Transacción registrada correctamente.');
      setOpen(false);
      setForm({ date: new Date().toISOString().slice(0, 10), type: 'EXPENSE', categoryId: '', description: '', amount: '', paymentMethod: 'CASH', reference: '' });
      load();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo registrar la transacción.');
    }
  };

  const submitCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/finance/categories', { method: 'POST', body: JSON.stringify(categoryForm) });
      showToast('success', 'Categoría creada correctamente.');
      setCategoryOpen(false);
      setCategoryForm({ name: '', type: 'EXPENSE' });
      load();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo crear la categoría.');
    }
  };

  const voidTransaction = async () => {
    if (!voidTarget) return;
    try {
      await apiRequest(`/finance/transactions/${voidTarget.id}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason: voidReason }),
      });
      showToast('success', 'Transacción anulada.');
      setVoidTarget(null);
      setVoidReason('');
      load();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo anular la transacción.');
    }
  };

  const visibleCategories = categories.filter((c) => c.type === form.type);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-5"><p className="text-xs font-semibold uppercase text-slate-500">Ingresos</p><p className="mt-2 text-2xl font-bold text-emerald-700">{formatMoney(summary.totalIncome, config.currencySymbol)}</p></div>
        <div className="card p-5"><p className="text-xs font-semibold uppercase text-slate-500">Gastos operativos</p><p className="mt-2 text-2xl font-bold text-rose-700">{formatMoney(summary.totalOperatingExpenses, config.currencySymbol)}</p></div>
        <div className="card p-5"><p className="text-xs font-semibold uppercase text-slate-500">Resultado neto de caja</p><p className="mt-2 text-2xl font-bold text-slate-900">{formatMoney(summary.netCashOperating, config.currencySymbol)}</p></div>
      </div>

      <div className="card p-4">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
          <div className="flex-1"><label className="label-field">Buscar</label><div className="relative"><Search className="h-4 w-4 absolute left-3 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} className="input-field pl-9" placeholder="Descripción, referencia o categoría" /></div></div>
          <div><label className="label-field">Tipo</label><select value={type} onChange={(e) => setType(e.target.value)} className="input-field"><option value="ALL">Todos</option><option value="INCOME">Ingresos</option><option value="EXPENSE">Gastos</option></select></div>
          <div><label className="label-field">Estado</label><select value={status} onChange={(e) => setStatus(e.target.value)} className="input-field"><option value="ALL">Todos</option><option value="CONFIRMED">Confirmados</option><option value="VOIDED">Anulados</option></select></div>
          {canEdit && <><button onClick={() => setCategoryOpen(true)} className="btn-secondary">Nueva categoría</button><button onClick={() => setOpen(true)} className="btn-primary"><Plus className="h-4 w-4" /> Registrar</button></>}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b"><tr>{['Fecha','Tipo','Categoría','Descripción','Monto','Método','Estado',''].map((h) => <th key={h} className="px-4 py-3 text-left text-xs uppercase text-slate-500">{h}</th>)}</tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={8} className="p-8 text-center text-slate-500">Cargando...</td></tr> : rows.length === 0 ? <tr><td colSpan={8} className="p-8 text-center text-slate-500">No hay transacciones.</td></tr> : rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-4 py-3">{new Date(r.date).toLocaleDateString('es-DO')}</td>
                  <td className="px-4 py-3">{r.type === 'INCOME' ? 'Ingreso' : r.type === 'EXPENSE' ? 'Gasto' : 'Compra'}</td>
                  <td className="px-4 py-3">{r.categoryName}</td>
                  <td className="px-4 py-3 max-w-xs truncate">{r.description}</td>
                  <td className={`px-4 py-3 font-semibold ${r.type === 'INCOME' ? 'text-emerald-700' : 'text-rose-700'}`}>{formatMoney(r.amount, config.currencySymbol)}</td>
                  <td className="px-4 py-3">{r.paymentMethod}</td>
                  <td className="px-4 py-3"><span className={r.status === 'CONFIRMED' ? 'text-emerald-700' : 'text-rose-700'}>{r.status === 'CONFIRMED' ? 'Confirmado' : 'Anulado'}</span></td>
                  <td className="px-4 py-3">{canEdit && r.status === 'CONFIRMED' && r.saleId == null && user?.role === 'ADMIN' && <button onClick={() => setVoidTarget(r)} className="rounded p-1.5 text-rose-600 hover:bg-rose-50" title="Anular transacción"><Ban className="h-4 w-4" /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Registrar transacción">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className="label-field">Fecha</label><input type="date" required value={form.date} onChange={(e) => setForm({...form,date:e.target.value})} className="input-field" /></div>
            <div><label className="label-field">Tipo</label><select value={form.type} onChange={(e) => setForm({...form,type:e.target.value,categoryId:''})} className="input-field"><option value="EXPENSE">Gasto</option><option value="INCOME">Ingreso</option></select></div>
            <div><label className="label-field">Categoría</label><select required value={form.categoryId} onChange={(e) => setForm({...form,categoryId:e.target.value})} className="input-field"><option value="">Seleccionar...</option>{visibleCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="label-field">Monto</label><input type="number" step="0.01" min="0.01" required value={form.amount} onChange={(e) => setForm({...form,amount:e.target.value})} className="input-field" /></div>
            <div><label className="label-field">Método de pago</label><select value={form.paymentMethod} onChange={(e) => setForm({...form,paymentMethod:e.target.value})} className="input-field"><option>CASH</option><option>TRANSFER</option><option>CARD</option><option>CREDIT</option></select></div>
            <div><label className="label-field">Referencia</label><input value={form.reference} onChange={(e) => setForm({...form,reference:e.target.value})} className="input-field" /></div>
          </div>
          <div><label className="label-field">Descripción</label><input required value={form.description} onChange={(e) => setForm({...form,description:e.target.value})} className="input-field" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setOpen(false)} className="btn-secondary">Cancelar</button><button type="submit" className="btn-primary">Guardar</button></div>
        </form>
      </Modal>

      <Modal open={categoryOpen} onClose={() => setCategoryOpen(false)} title="Nueva categoría">
        <form onSubmit={submitCategory} className="space-y-4"><div><label className="label-field">Nombre</label><input required value={categoryForm.name} onChange={(e) => setCategoryForm({...categoryForm,name:e.target.value})} className="input-field" /></div><div><label className="label-field">Tipo</label><select value={categoryForm.type} onChange={(e) => setCategoryForm({...categoryForm,type:e.target.value})} className="input-field"><option value="EXPENSE">Gasto</option><option value="INCOME">Ingreso</option></select></div><div className="flex justify-end gap-2"><button type="button" onClick={() => setCategoryOpen(false)} className="btn-secondary">Cancelar</button><button type="submit" className="btn-primary">Crear</button></div></form>
      </Modal>

      <Modal open={Boolean(voidTarget)} onClose={() => setVoidTarget(null)} title="Anular transacción">
        <div className="space-y-4"><p className="text-sm text-slate-600">{voidTarget?.description}</p><div><label className="label-field">Motivo</label><textarea required value={voidReason} onChange={(e) => setVoidReason(e.target.value)} className="input-field min-h-24" /></div><div className="flex justify-end gap-2"><button onClick={() => setVoidTarget(null)} className="btn-secondary">Cancelar</button><button onClick={voidTransaction} className="btn-danger">Anular</button></div></div>
      </Modal>
    </div>
  );
}
