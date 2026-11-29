import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Package,
  AlertTriangle,
  BarChart3,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DashboardData, Product } from '../types';
import { formatMoney, formatQty } from '../utils/format';

export function DashboardPage() {
  const { config } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [productId, setProductId] = useState('ALL');
  const [modality, setModality] = useState('ALL');

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      if (productId !== 'ALL') qs.set('productId', productId);
      if (modality !== 'ALL') qs.set('modality', modality);

      const [dashRes, prodRes] = await Promise.all([
        apiRequest<DashboardData>(`/dashboard?${qs.toString()}`),
        apiRequest<{ products: Product[] }>('/products?status=ACTIVE'),
      ]);
      setData(dashRes);
      setProducts(prodRes.products);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Error al cargar dashboard.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [startDate, endDate, productId, modality]);

  const applyPresetDays = (days: number | null) => {
    if (days === null) {
      setStartDate('');
      setEndDate('');
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setStartDate(start.toISOString().slice(0, 10));
    setEndDate(end.toISOString().slice(0, 10));
  };

  const c = config.currencySymbol;

  return (
    <div className="space-y-6">
      {/* Filters Bar */}
      <div className="card p-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
            <div>
              <label className="label-field">Desde</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-field">Hasta</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-field">Producto</label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="input-field"
              >
                <option value="ALL">Todos los productos</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-field">Modalidad</label>
              <select
                value={modality}
                onChange={(e) => setModality(e.target.value)}
                className="input-field"
              >
                <option value="ALL">Detalle y Por Mayor</option>
                <option value="RETAIL">Solo Al Detalle</option>
                <option value="WHOLESALE">Solo Al Por Mayor</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => applyPresetDays(7)}
              className="btn-secondary text-xs px-3 py-2"
            >
              7 días
            </button>
            <button
              type="button"
              onClick={() => applyPresetDays(30)}
              className="btn-secondary text-xs px-3 py-2"
            >
              30 días
            </button>
            <button
              type="button"
              onClick={() => applyPresetDays(null)}
              className="btn-secondary text-xs px-3 py-2"
            >
              Histórico
            </button>
            <button
              type="button"
              onClick={loadDashboard}
              className="btn-primary text-xs px-3 py-2"
              title="Actualizar indicadores"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </div>
      </div>

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card p-5 h-28 animate-pulse bg-slate-100" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            <div className="card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Ingresos del Período
                </span>
                <span className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
                  <TrendingUp className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {formatMoney(data.kpis.totalIncome, c)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Ventas netas: {formatMoney(data.kpis.salesRevenue, c)}
              </p>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Gastos Operativos
                </span>
                <span className="rounded-lg bg-rose-50 p-2 text-rose-600">
                  <TrendingDown className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {formatMoney(data.kpis.totalExpenses, c)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                COGS (costo venta): {formatMoney(data.kpis.cogs, c)}
              </p>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Beneficio Bruto
                </span>
                <span className="rounded-lg bg-sky-50 p-2 text-sky-600">
                  <BarChart3 className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {formatMoney(data.kpis.grossProfit, c)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Margen bruto: {data.kpis.grossMarginPct.toFixed(1)}%
              </p>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Beneficio Neto Est.
                </span>
                <span
                  className={`rounded-lg p-2 ${
                    data.kpis.netProfit >= 0
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  <DollarSign className="h-4 w-4" />
                </span>
              </div>
              <div
                className={`mt-2 text-2xl font-bold ${
                  data.kpis.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatMoney(data.kpis.netProfit, c)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Bruto menos gastos operativos
              </p>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Valor de Inventario
                </span>
                <span className="rounded-lg bg-slate-100 p-2 text-slate-700">
                  <Package className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {formatMoney(data.kpis.inventoryValue, c)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {data.kpis.lowStockCount > 0 ? (
                  <span className="text-amber-700 font-semibold">
                    {data.kpis.lowStockCount} producto(s) con stock bajo
                  </span>
                ) : (
                  <span>{data.kpis.activeProductsCount} productos activos OK</span>
                )}
              </p>
            </div>
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="card p-5 xl:col-span-2">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Evolución de Ingresos, Costos y Gastos
                  </h2>
                  <p className="text-xs text-slate-500">
                    Flujo cronológico calculado sobre operaciones confirmadas
                  </p>
                </div>
              </div>
              <div className="h-72">
                {data.evolutionSeries.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-400">
                    Sin movimientos registrados en el período seleccionado.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.evolutionSeries}>
                      <defs>
                        <linearGradient id="incGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#059669" stopOpacity={0.25} />
                          <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#e11d48" stopOpacity={0.2} />
                          <stop offset="95%" stopColor="#e11d48" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(val: number) => formatMoney(val, c)}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Area
                        type="monotone"
                        dataKey="income"
                        name="Ingresos"
                        stroke="#059669"
                        strokeWidth={2}
                        fill="url(#incGrad)"
                      />
                      <Area
                        type="monotone"
                        dataKey="cogs"
                        name="Costo Mercancía"
                        stroke="#0ea5e9"
                        strokeWidth={2}
                        fillOpacity={0}
                      />
                      <Area
                        type="monotone"
                        dataKey="expenses"
                        name="Gastos Operativos"
                        stroke="#e11d48"
                        strokeWidth={2}
                        fill="url(#expGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="card p-5">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Ventas: Detalle vs. Por Mayor
                </h2>
                <p className="text-xs text-slate-500">
                  Comparativa por canal comercial
                </p>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.retailVsWholesale}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: number) => formatMoney(val, c)} />
                    <Bar
                      dataKey="sales"
                      name="Ventas Netas"
                      fill="#0F172A"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                {data.retailVsWholesale.map((m) => (
                  <div key={m.modality} className="rounded-lg bg-slate-50 p-3">
                    <div className="text-xs text-slate-500">{m.label}</div>
                    <div className="text-sm font-bold text-slate-900">
                      {formatMoney(m.sales, c)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {m.count} factura(s)
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Charts Row 2: Top Products & Inventory Alerts */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Product Profitability */}
            <div className="card p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Rentabilidad y Productos Más Vendidos
                  </h2>
                  <p className="text-xs text-slate-500">
                    Ventas netas, costo real y margen bruto por producto
                  </p>
                </div>
                <Link
                  to="/reportes"
                  className="text-xs font-medium text-emerald-700 hover:underline"
                >
                  Ver reportes →
                </Link>
              </div>

              {data.productProfitability.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  No hay ventas confirmadas para mostrar rentabilidad.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                        <th className="pb-2">Producto</th>
                        <th className="pb-2 text-right">Unid.</th>
                        <th className="pb-2 text-right">Ventas</th>
                        <th className="pb-2 text-right">Beneficio</th>
                        <th className="pb-2 text-right">Margen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.productProfitability.map((item) => (
                        <tr key={item.productId} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-2">
                            <div className="font-medium text-slate-900">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.code} · {item.category}
                            </div>
                          </td>
                          <td className="py-2.5 text-right tabular-nums">
                            {formatQty(item.unitsSold)} {item.unit}
                          </td>
                          <td className="py-2.5 text-right tabular-nums font-medium">
                            {formatMoney(item.netSales, c)}
                          </td>
                          <td className="py-2.5 text-right tabular-nums text-emerald-700 font-semibold">
                            {formatMoney(item.grossProfit, c)}
                          </td>
                          <td className="py-2.5 text-right tabular-nums">
                            <span className="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                              {item.marginPct.toFixed(1)}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Available Units & Low Stock Alerts */}
            <div className="card p-5 space-y-5">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    Productos con Existencias Bajas
                  </h2>
                  <Link
                    to="/inventario"
                    className="text-xs font-medium text-emerald-700 hover:underline"
                  >
                    Gestionar inventario →
                  </Link>
                </div>

                {data.lowStockProducts.length === 0 ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-800">
                    Todos los productos activos superan su nivel mínimo de inventario.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {data.lowStockProducts.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2"
                      >
                        <div>
                          <div className="text-xs font-semibold text-amber-950">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-amber-800">
                            {p.code} · Mínimo: {formatQty(p.minStock)} {p.unit}
                          </div>
                        </div>
                        <span className="rounded-md bg-amber-200/80 px-2 py-1 text-xs font-bold text-amber-950 tabular-nums">
                          {formatQty(p.stock)} {p.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-3">
                  Unidades Disponibles por Producto
                </h3>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {data.unitsByProduct.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between text-sm py-1.5 border-b border-slate-100 last:border-0"
                    >
                      <div className="min-w-0 pr-2">
                        <span className="font-medium text-slate-800 truncate block">
                          {p.name}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Valor: {formatMoney(p.inventoryValue, c)}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-semibold tabular-nums px-2 py-0.5 rounded-md ${
                          p.isLowStock
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        {formatQty(p.stock)} {p.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
