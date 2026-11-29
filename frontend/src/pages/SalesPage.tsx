import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Eye,
  Ban,
  ShieldAlert,
  ShoppingCart,
} from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Product, Sale } from '../types';
import {
  formatDateTime,
  formatMoney,
  formatQty,
  PAYMENT_METHOD_LABELS,
  SALE_STATUS_LABELS,
} from '../utils/format';
import { Modal } from '../components/Modal';

interface DraftLine {
  productId: string;
  quantity: string;
  unitPrice: string;
  discount: string;
}

export function SalesPage() {
  const { user, config } = useAuth();
  const { showToast } = useToast();
  const c = config.currencySymbol;
  const canOperate = user?.role === 'ADMIN' || user?.role === 'OPERATOR';
  const isAdmin = user?.role === 'ADMIN';

  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Filters
  const [q, setQ] = useState('');
  const [modalityFilter, setModalityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // New Sale modal
  const [newOpen, setNewOpen] = useState(false);
  const [modality, setModality] = useState<'RETAIL' | 'WHOLESALE'>('RETAIL');
  const [paymentMethod, setPaymentMethod] = useState<
    'CASH' | 'TRANSFER' | 'CARD' | 'CREDIT'
  >('CASH');
  const [customerName, setCustomerName] = useState('');
  const [customerDocument, setCustomerDocument] = useState('');
  const [taxRate, setTaxRate] = useState(String(config.taxRate));
  const [globalDiscount, setGlobalDiscount] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [submittingSale, setSubmittingSale] = useState(false);
  const [scanValue, setScanValue] = useState('');
  const scanInputRef = useRef<HTMLInputElement>(null);

  // Admin Stock Override state
  const [needsOverride, setNeedsOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  // Detail & Void modals
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null);
  const [voidAction, setVoidAction] = useState<'VOID' | 'RETURN'>('VOID');
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  const loadData = async (targetPage = page) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(targetPage),
        pageSize: '15',
      });
      if (q.trim()) qs.set('q', q.trim());
      if (modalityFilter !== 'ALL') qs.set('modality', modalityFilter);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);

      const [salesRes, prodRes] = await Promise.all([
        apiRequest<{
          sales: Sale[];
          pagination: { page: number; totalPages: number };
        }>(`/sales?${qs.toString()}`),
        apiRequest<{ products: Product[] }>('/products?status=ACTIVE'),
      ]);
      setSales(salesRes.sales);
      setPage(salesRes.pagination.page);
      setTotalPages(salesRes.pagination.totalPages);
      setProducts(prodRes.products);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Error al cargar ventas.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(1);
  }, [q, modalityFilter, statusFilter, startDate, endDate]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  useEffect(() => {
    if (newOpen) {
      scanInputRef.current?.focus();
    }
  }, [newOpen]);

  const openNewSaleModal = () => {
    setModality('RETAIL');
    setPaymentMethod('CASH');
    setCustomerName('');
    setCustomerDocument('');
    setTaxRate(String(config.taxRate));
    setGlobalDiscount('0');
    setNotes('');
    setScanValue('');
    setNeedsOverride(false);
    setOverrideReason('');
    setAdminEmail('');
    setAdminPassword('');
    setLines([]);
    setNewOpen(true);
  };

  const handleBarcodeScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const scannedCode = scanValue.trim().toLocaleUpperCase();
    if (!scannedCode) return;

    const product = products.find(
      (item) =>
        item.barcode?.trim().toLocaleUpperCase() === scannedCode ||
        item.code.toLocaleUpperCase() === scannedCode
    );

    setScanValue('');
    if (!product) {
      showToast('error', `No se encontró un producto con el código ${scannedCode}.`);
      scanInputRef.current?.focus();
      return;
    }

    setLines((currentLines) => {
      const existingIndex = currentLines.findIndex(
        (line) => line.productId === product.id
      );
      if (existingIndex >= 0) {
        return currentLines.map((line, index) =>
          index === existingIndex
            ? { ...line, quantity: String(Number(line.quantity || 0) + 1) }
            : line
        );
      }

      return [
        ...currentLines,
        {
          productId: product.id,
          quantity: '1',
          unitPrice: String(
            modality === 'WHOLESALE' ? product.wholesalePrice : product.retailPrice
          ),
          discount: '0',
        },
      ];
    });
    scanInputRef.current?.focus();
  };

  const handleModalityChange = (nextMod: 'RETAIL' | 'WHOLESALE') => {
    setModality(nextMod);
    setLines((prev) =>
      prev.map((line) => {
        const p = productMap.get(line.productId);
        if (!p) return line;
        return {
          ...line,
          unitPrice: String(
            nextMod === 'WHOLESALE' ? p.wholesalePrice : p.retailPrice
          ),
        };
      })
    );
  };

  const addLine = () => {
    const first = products[0];
    if (!first) return;
    setLines((prev) => [
      ...prev,
      {
        productId: first.id,
        quantity: '1',
        unitPrice: String(
          modality === 'WHOLESALE' ? first.wholesalePrice : first.retailPrice
        ),
        discount: '0',
      },
    ]);
  };

  const updateLine = (idx: number, patch: Partial<DraftLine>) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const next = { ...l, ...patch };
        if (patch.productId) {
          const p = productMap.get(patch.productId);
          if (p) {
            next.unitPrice = String(
              modality === 'WHOLESALE' ? p.wholesalePrice : p.retailPrice
            );
          }
        }
        return next;
      })
    );
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const previewTotals = useMemo(() => {
    let subtotal = 0;
    let lineDiscounts = 0;
    let cost = 0;
    let hasShortage = false;

    const requestedByProduct = new Map<string, number>();
    for (const line of lines) {
      const qty = Math.max(0, Number(line.quantity || 0));
      const price = Math.max(0, Number(line.unitPrice || 0));
      const disc = Math.max(0, Number(line.discount || 0));
      const p = productMap.get(line.productId);

      subtotal += qty * price;
      lineDiscounts += disc;
      if (p) {
        cost += qty * p.unitCost;
        requestedByProduct.set(
          p.id,
          (requestedByProduct.get(p.id) || 0) + qty
        );
      }
    }

    for (const [pid, reqQty] of requestedByProduct.entries()) {
      const p = productMap.get(pid);
      if (p && reqQty > p.stock) {
        hasShortage = true;
      }
    }

    const gDisc = Math.max(0, Number(globalDiscount || 0));
    const discountTotal = lineDiscounts + gDisc;
    const netSales = Math.max(0, subtotal - discountTotal);
    const rate = Math.max(0, Number(taxRate || 0));
    const taxAmount = netSales * (rate / 100);
    const total = netSales + taxAmount;
    const grossMargin = netSales - cost;

    return {
      subtotal,
      discountTotal,
      netSales,
      taxAmount,
      total,
      cost,
      grossMargin,
      hasShortage,
    };
  }, [lines, globalDiscount, taxRate, productMap]);

  const handleConfirmSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) {
      showToast('warning', 'Agregue al menos un producto a la venta.');
      return;
    }

    setSubmittingSale(true);
    try {
      const res = await apiRequest<{ sale: Sale }>('/sales', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          customerDocument,
          modality,
          paymentMethod,
          globalDiscount: Number(globalDiscount || 0),
          taxRate: Number(taxRate || 0),
          notes,
          authorizeStockOverride: needsOverride,
          stockOverrideReason: overrideReason,
          adminOverrideEmail: adminEmail || undefined,
          adminOverridePassword: adminPassword || undefined,
          items: lines.map((l) => ({
            productId: l.productId,
            quantity: Number(l.quantity),
            unitPrice: Number(l.unitPrice),
            discount: Number(l.discount || 0),
          })),
        }),
      });

      showToast(
        'success',
        `Venta ${res.sale.invoiceNumber} confirmada. Inventario e ingreso actualizados.`
      );
      setNewOpen(false);
      await loadData(1);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_STOCK') {
        setNeedsOverride(true);
        showToast('warning', err.message);
      } else {
        showToast(
          'error',
          err instanceof Error ? err.message : 'Error al confirmar venta.'
        );
      }
    } finally {
      setSubmittingSale(false);
    }
  };

  const handleVoidSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    setVoiding(true);
    try {
      await apiRequest(`/sales/${voidTarget.id}/void`, {
        method: 'POST',
        body: JSON.stringify({
          action: voidAction,
          reason: voidReason,
        }),
      });
      showToast(
        'success',
        `Venta ${voidTarget.invoiceNumber} ${
          voidAction === 'RETURN' ? 'devuelta' : 'anulada'
        } con movimiento inverso.`
      );
      setVoidTarget(null);
      setVoidReason('');
      await loadData(page);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Error al anular venta.'
      );
    } finally {
      setVoiding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Action & Filters */}
      <div className="card p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Operaciones Comerciales (Detalle y Por Mayor)
            </h2>
            <p className="text-xs text-slate-500">
              Cada venta confirmada descuenta inventario y genera su ingreso financiero
              en la misma transacción.
            </p>
          </div>
          {canOperate && (
            <button
              onClick={openNewSaleModal}
              disabled={products.length === 0}
              className="btn-primary shrink-0"
            >
              <Plus className="h-4 w-4" />
              Nueva Venta
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Factura o cliente..."
              className="input-field pl-9"
            />
          </div>
          <select
            value={modalityFilter}
            onChange={(e) => setModalityFilter(e.target.value)}
            className="input-field"
          >
            <option value="ALL">Todas las modalidades</option>
            <option value="RETAIL">Al Detalle</option>
            <option value="WHOLESALE">Al Por Mayor</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-field"
          >
            <option value="ALL">Todos los estados</option>
            <option value="CONFIRMED">Confirmadas</option>
            <option value="VOIDED">Anuladas</option>
            <option value="RETURNED">Devueltas</option>
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="input-field"
            title="Fecha desde"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="input-field"
            title="Fecha hasta"
          />
        </div>
      </div>

      {/* Sales Table */}
      <div className="card p-4 sm:p-5">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Cargando ventas...
          </div>
        ) : sales.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <ShoppingCart className="h-8 w-8 text-slate-300 mx-auto" />
            <div className="text-sm text-slate-500">
              No se encontraron ventas para los filtros seleccionados.
            </div>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                    <th className="py-3 pr-2">Factura / Fecha</th>
                    <th className="py-3 px-2">Cliente</th>
                    <th className="py-3 px-2">Modalidad / Pago</th>
                    <th className="py-3 px-2 text-right">Ventas Netas</th>
                    <th className="py-3 px-2 text-right">Total</th>
                    <th className="py-3 px-2 text-right">Costo</th>
                    <th className="py-3 px-2 text-right">Margen Bruto</th>
                    <th className="py-3 px-2 text-center">Estado</th>
                    <th className="py-3 pl-2 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-2">
                        <div className="font-semibold text-slate-900">
                          {s.invoiceNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDateTime(s.date)}
                        </div>
                      </td>
                      <td className="py-3 px-2">
                        <div className="font-medium text-slate-800">
                          {s.customerName || 'Cliente Contado'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Por: {s.userName}
                        </div>
                      </td>
                      <td className="py-3 px-2">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            s.modality === 'WHOLESALE'
                              ? 'bg-sky-50 text-sky-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {s.modality === 'WHOLESALE' ? 'Por Mayor' : 'Detalle'}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {PAYMENT_METHOD_LABELS[s.paymentMethod] || s.paymentMethod}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        {formatMoney(s.netSales, c)}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums font-bold text-slate-900">
                        {formatMoney(s.total, c)}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums text-slate-600">
                        {formatMoney(s.totalCost, c)}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        <div className="font-semibold text-emerald-700">
                          {formatMoney(s.grossMargin, c)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {s.marginPct.toFixed(1)}%
                        </div>
                      </td>
                      <td className="py-3 px-2 text-center">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            s.status === 'CONFIRMED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {SALE_STATUS_LABELS[s.status] || s.status}
                        </span>
                      </td>
                      <td className="py-3 pl-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => setSelectedSale(s)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Ver detalle de venta"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {isAdmin && s.status === 'CONFIRMED' && (
                            <button
                              onClick={() => {
                                setVoidTarget(s);
                                setVoidAction('VOID');
                                setVoidReason('');
                              }}
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                              title="Anular o devolver venta"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-100 text-xs text-slate-600">
              <span>
                Página {page} de {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => loadData(page - 1)}
                  className="btn-secondary px-3 py-1 text-xs"
                >
                  Anterior
                </button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => loadData(page + 1)}
                  className="btn-secondary px-3 py-1 text-xs"
                >
                  Siguiente
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* New Sale Modal */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="Registrar Nueva Venta"
        subtitle="Soporta múltiples productos, descuentos, impuestos configurables y cálculo automático de margen."
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={handleConfirmSale} className="space-y-5">
          <div>
            <label className="label-field" htmlFor="sale-barcode">
              Escanear código de barras
            </label>
            <input
              id="sale-barcode"
              ref={scanInputRef}
              type="text"
              value={scanValue}
              onChange={(e) => setScanValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleBarcodeScan(e);
              }}
              placeholder="Escanea aquí; el producto se agrega al carrito"
              className="input-field"
              autoComplete="off"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              El escaneo agrega el producto, pero no cobra ni confirma la venta.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="label-field">Modalidad *</label>
              <select
                value={modality}
                onChange={(e) =>
                  handleModalityChange(e.target.value as 'RETAIL' | 'WHOLESALE')
                }
                className="input-field"
              >
                <option value="RETAIL">Al Detalle</option>
                <option value="WHOLESALE">Al Por Mayor</option>
              </select>
            </div>
            <div>
              <label className="label-field">Método de Pago *</label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as typeof paymentMethod)
                }
                className="input-field"
              >
                <option value="CASH">Efectivo</option>
                <option value="TRANSFER">Transferencia</option>
                <option value="CARD">Tarjeta</option>
                <option value="CREDIT">Crédito</option>
              </select>
            </div>
            <div>
              <label className="label-field">Cliente</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Cliente Contado"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-field">RNC / Cédula</label>
              <input
                type="text"
                value={customerDocument}
                onChange={(e) => setCustomerDocument(e.target.value)}
                placeholder="Opcional"
                className="input-field"
              />
            </div>
          </div>

          {/* Lines */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Productos de la venta
              </span>
              <button
                type="button"
                onClick={addLine}
                className="btn-secondary text-xs px-3 py-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar producto
              </button>
            </div>

            <div className="space-y-2">
              {lines.map((line, idx) => {
                const p = productMap.get(line.productId);
                const qty = Number(line.quantity || 0);
                const overStock = p ? qty > p.stock : false;
                const lineNet =
                  qty * Number(line.unitPrice || 0) - Number(line.discount || 0);

                return (
                  <div
                    key={idx}
                    className={`grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-xl border p-3 ${
                      overStock
                        ? 'border-amber-300 bg-amber-50/60'
                        : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="sm:col-span-5">
                      <label className="label-field">Producto</label>
                      <select
                        value={line.productId}
                        onChange={(e) =>
                          updateLine(idx, { productId: e.target.value })
                        }
                        className="input-field"
                      >
                        {products.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.code} — {prod.name} (Disp: {formatQty(prod.stock)}{' '}
                            {prod.unit})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="label-field">Cantidad</label>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        required
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(idx, { quantity: e.target.value })
                        }
                        className="input-field"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="label-field">Precio ({c})</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={line.unitPrice}
                        onChange={(e) =>
                          updateLine(idx, { unitPrice: e.target.value })
                        }
                        className="input-field"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="label-field">Desc. ({c})</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={line.discount}
                        onChange={(e) =>
                          updateLine(idx, { discount: e.target.value })
                        }
                        className="input-field"
                      />
                    </div>
                    <div className="sm:col-span-1 flex items-center justify-between sm:justify-end gap-2">
                      <span className="sm:hidden text-xs font-semibold">
                        {formatMoney(lineNet, c)}
                      </span>
                      <button
                        type="button"
                        disabled={lines.length === 1}
                        onClick={() => removeLine(idx)}
                        className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                        title="Quitar línea"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {overStock && p && (
                      <div className="sm:col-span-12 text-xs text-amber-800 font-medium">
                        Advertencia: cantidad supera el stock disponible (
                        {formatQty(p.stock)} {p.unit}). Requiere autorización
                        administrativa.
                      </div>
                    )}
                  </div>
                );
              })}
              {lines.length === 0 && (
                <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
                  Escanea un producto o pulsa Agregar producto para comenzar.
                </p>
              )}
            </div>
          </div>

          {/* Tax, Global Discount & Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-field">Descuento Global ({c})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={globalDiscount}
                    onChange={(e) => setGlobalDiscount(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-field">Impuesto (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={taxRate}
                    onChange={(e) => setTaxRate(e.target.value)}
                    className="input-field"
                  />
                </div>
              </div>
              <div>
                <label className="label-field">Notas / Observaciones</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Observaciones adicionales..."
                  className="input-field"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal:</span>
                <span className="tabular-nums">
                  {formatMoney(previewTotals.subtotal, c)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Descuentos:</span>
                <span className="tabular-nums">
                  -{formatMoney(previewTotals.discountTotal, c)}
                </span>
              </div>
              <div className="flex justify-between text-slate-700 font-medium">
                <span>Ventas Netas:</span>
                <span className="tabular-nums">
                  {formatMoney(previewTotals.netSales, c)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Impuesto ({taxRate || 0}%):</span>
                <span className="tabular-nums">
                  {formatMoney(previewTotals.taxAmount, c)}
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
                <span>Total General:</span>
                <span className="tabular-nums">
                  {formatMoney(previewTotals.total, c)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 pt-1">
                <span>Costo estimado (COGS): {formatMoney(previewTotals.cost, c)}</span>
                <span className="text-emerald-700 font-semibold">
                  Margen: {formatMoney(previewTotals.grossMargin, c)}
                </span>
              </div>
            </div>
          </div>

          {/* Admin Authorization Override when stock is insufficient */}
          {(needsOverride || previewTotals.hasShortage) && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
              <div className="flex items-start gap-2 text-amber-900">
                <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold uppercase">
                    Autorización Administrativa Requerida por Stock Insuficiente
                  </div>
                  <p className="text-xs mt-0.5">
                    No se permiten ventas por encima del inventario disponible sin
                    aprobación explícita de un Administrador.
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={needsOverride}
                  onChange={(e) => setNeedsOverride(e.target.checked)}
                />
                Autorizar venta excepcionalmente con inventario negativo
              </label>

              {needsOverride && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className={isAdmin ? 'sm:col-span-3' : ''}>
                    <label className="label-field">Motivo de autorización *</label>
                    <input
                      type="text"
                      required={needsOverride}
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Ej. Lote en camino confirmado hoy"
                      className="input-field"
                    />
                  </div>
                  {!isAdmin && (
                    <>
                      <div>
                        <label className="label-field">Correo Admin *</label>
                        <input
                          type="email"
                          required={needsOverride}
                          value={adminEmail}
                          onChange={(e) => setAdminEmail(e.target.value)}
                          placeholder="admin@cocosrl.do"
                          className="input-field"
                        />
                      </div>
                      <div>
                        <label className="label-field">Contraseña Admin *</label>
                        <input
                          type="password"
                          required={needsOverride}
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                          className="input-field"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setNewOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submittingSale}
              className="btn-primary"
            >
              {submittingSale ? 'Confirmando...' : 'Confirmar Venta'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Sale Detail Modal */}
      <Modal
        open={!!selectedSale}
        onClose={() => setSelectedSale(null)}
        title={
          selectedSale ? `Detalle de Venta ${selectedSale.invoiceNumber}` : ''
        }
        subtitle={
          selectedSale ? `${formatDateTime(selectedSale.date)} · ${selectedSale.customerName}` : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedSale && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 p-3 border border-slate-200">
              <div>
                <div className="text-[11px] text-slate-500">Modalidad</div>
                <div className="font-semibold">
                  {selectedSale.modality === 'WHOLESALE' ? 'Por Mayor' : 'Detalle'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Pago</div>
                <div className="font-semibold">
                  {PAYMENT_METHOD_LABELS[selectedSale.paymentMethod]}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Estado</div>
                <div className="font-semibold">
                  {SALE_STATUS_LABELS[selectedSale.status]}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Registrado por</div>
                <div className="font-semibold">{selectedSale.userName}</div>
              </div>
            </div>

            {selectedSale.stockOverrideAuthorizedBy && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Autorización de stock negativo:</strong>{' '}
                {selectedSale.stockOverrideAuthorizedBy} —{' '}
                {selectedSale.stockOverrideReason}
              </div>
            )}

            {selectedSale.status !== 'CONFIRMED' && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                <strong>{SALE_STATUS_LABELS[selectedSale.status]}</strong> por{' '}
                {selectedSale.voidedBy} el{' '}
                {selectedSale.voidedAt ? formatDateTime(selectedSale.voidedAt) : ''} —
                Motivo: {selectedSale.voidReason}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                    <th className="py-2">Producto</th>
                    <th className="py-2 text-right">Cant.</th>
                    <th className="py-2 text-right">Precio</th>
                    <th className="py-2 text-right">Desc.</th>
                    <th className="py-2 text-right">Neto</th>
                    <th className="py-2 text-right">Costo</th>
                    <th className="py-2 text-right">Margen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedSale.items?.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2">
                        <div className="font-medium text-slate-900">
                          {item.productName}
                        </div>
                        <div className="text-slate-400">{item.productCode}</div>
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {formatQty(item.quantity)} {item.productUnit}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {formatMoney(item.unitPrice, c)}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {formatMoney(item.discount, c)}
                      </td>
                      <td className="py-2 text-right tabular-nums font-medium">
                        {formatMoney(item.lineNet, c)}
                      </td>
                      <td className="py-2 text-right tabular-nums text-slate-500">
                        {formatMoney(item.lineCost, c)}
                      </td>
                      <td className="py-2 text-right tabular-nums text-emerald-700 font-semibold">
                        {formatMoney(item.lineGrossProfit, c)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1 text-xs">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span>{formatMoney(selectedSale.subtotal, c)}</span>
              </div>
              <div className="flex justify-between">
                <span>Descuentos:</span>
                <span>-{formatMoney(selectedSale.discountTotal, c)}</span>
              </div>
              <div className="flex justify-between">
                <span>Ventas Netas:</span>
                <span>{formatMoney(selectedSale.netSales, c)}</span>
              </div>
              <div className="flex justify-between">
                <span>Impuestos ({selectedSale.taxRate}%):</span>
                <span>{formatMoney(selectedSale.taxAmount, c)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold pt-1 border-t border-slate-200">
                <span>Total Facturado:</span>
                <span>{formatMoney(selectedSale.total, c)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Void / Return Modal */}
      <Modal
        open={!!voidTarget}
        onClose={() => setVoidTarget(null)}
        title={`Anular o Devolver ${voidTarget?.invoiceNumber || ''}`}
        subtitle="La operación original se conservará en el historial y se generarán movimientos inversos en inventario y finanzas."
      >
        <form onSubmit={handleVoidSale} className="space-y-4">
          <div>
            <label className="label-field">Tipo de reversión</label>
            <select
              value={voidAction}
              onChange={(e) =>
                setVoidAction(e.target.value as 'VOID' | 'RETURN')
              }
              className="input-field"
            >
              <option value="VOID">Anulación de factura</option>
              <option value="RETURN">Devolución de mercancía</option>
            </select>
          </div>
          <div>
            <label className="label-field">Motivo obligatorio *</label>
            <textarea
              required
              minLength={4}
              rows={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Indique el motivo de la anulación o devolución..."
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setVoidTarget(null)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={voiding} className="btn-danger">
              {voiding ? 'Procesando...' : 'Confirmar Reversión'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
