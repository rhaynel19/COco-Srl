import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { apiRequest, downloadReportFile } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { BuiltReport } from '../types';

const reportOptions = [
  ['income-statement', 'Estado de ingresos y gastos'],
  ['sales-by-product', 'Ventas por producto'],
  ['sales-by-modality', 'Ventas detalle y por mayor'],
  ['product-profitability', 'Rentabilidad por producto'],
  ['current-inventory', 'Inventario actual'],
  ['inventory-movements', 'Movimientos de inventario'],
  ['low-stock', 'Existencias bajas'],
] as const;

export function ReportsPage() {
  const { config } = useAuth();
  const { showToast } = useToast();
  const [type, setType] = useState<(typeof reportOptions)[number][0]>('income-statement');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [report, setReport] = useState<BuiltReport | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      const res = await apiRequest<{ report: BuiltReport }>(`/reports/${type}?${qs}`);
      setReport(res.report);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo generar el reporte.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [type, startDate, endDate]);

  const exportReport = async (format: 'xlsx' | 'pdf') => {
    try {
      await downloadReportFile(type, format, { startDate, endDate });
      showToast('success', `Reporte exportado a ${format.toUpperCase()}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo exportar.');
    }
  };

  const formatValue = (value: string | number, format?: string) => {
    if (format === 'currency') return `${config.currencySymbol} ${Number(value).toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (format === 'number') return Number(value).toLocaleString('es-DO', { maximumFractionDigits: 3 });
    if (format === 'percent') return `${Number(value).toLocaleString('es-DO', { maximumFractionDigits: 2 })}%`;
    if (format === 'date') return new Date(String(value)).toLocaleDateString('es-DO');
    return String(value);
  };

  return (
    <div className="space-y-6">
      <div className="card p-4">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
          <div className="flex-1"><label className="label-field">Tipo de reporte</label><select value={type} onChange={(e) => setType(e.target.value as typeof type)} className="input-field">{reportOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          <div><label className="label-field">Desde</label><input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-field" /></div>
          <div><label className="label-field">Hasta</label><input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-field" /></div>
          <button onClick={() => exportReport('xlsx')} className="btn-secondary"><FileSpreadsheet className="h-4 w-4" /> Excel</button>
          <button onClick={() => exportReport('pdf')} className="btn-primary"><FileText className="h-4 w-4" /> PDF</button>
        </div>
      </div>

      {loading ? (
        <div className="card p-12 text-center text-slate-500">Generando reporte...</div>
      ) : report ? (
        <div className="space-y-4">
          <div className="card p-5">
            <h2 className="text-lg font-bold text-slate-900">{report.title}</h2>
            <p className="mt-1 text-sm text-slate-500">{report.subtitle}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {report.summary.map((item) => <div key={item.label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><span className="text-xs text-slate-500">{item.label}: </span><span className="text-sm font-semibold text-slate-900">{item.value}</span></div>)}
            </div>
          </div>
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b"><tr>{report.columns.map((col) => <th key={col.key} className="px-4 py-3 text-left text-xs uppercase text-slate-500 whitespace-nowrap">{col.label}</th>)}</tr></thead>
                <tbody>{report.rows.length ? report.rows.map((row, index) => <tr key={index} className="border-b last:border-0">{report.columns.map((col) => <td key={col.key} className="px-4 py-3 whitespace-nowrap">{formatValue(row[col.key] ?? '—', col.format)}</td>)}</tr>) : <tr><td colSpan={report.columns.length} className="p-8 text-center text-slate-500">No existen datos para este reporte.</td></tr>}</tbody>
              </table>
            </div>
          </div>
          <button onClick={() => exportReport('xlsx')} className="btn-secondary"><Download className="h-4 w-4" /> Descargar Excel</button>
        </div>
      ) : null}
    </div>
  );
}
