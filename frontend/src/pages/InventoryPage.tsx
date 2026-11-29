import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Edit3,
  ArrowUpDown,
  AlertTriangle,
  Package,
  History,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { InventoryMovement, Product } from '../types';
import {
  formatDateTime,
  formatMoney,
  formatQty,
  MOVEMENT_TYPE_LABELS,
} from '../utils/format';
import { Modal } from '../components/Modal';

const CATEGORIES = ['Coco', 'Caña de Azúcar', 'Café', 'Derivados', 'Otros'];
const UNITS = ['Unidad', 'Libra', 'Quintal', 'Saco', 'Atado', 'Galón', 'Litro', 'Caja'];

export function InventoryPage() {
  const { user, config } = useAuth();
  const { showToast } = useToast();
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR';
  const c = config.currencySymbol;

  const [tab, setTab] = useState<'products' | 'movements'>('products');
  const [products, setProducts] = useState<Product[]>([]);
  const [summary, setSummary] = useState({
    totalProducts: 0,
    activeProducts: 0,
    lowStockCount: 0,
    totalInventoryValue: 0,
  });
  const [loadingProducts, setLoadingProducts] = useState(true);

  // Product filters
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Movements state
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [movLoading, setMovLoading] = useState(false);
  const [movPage, setMovPage] = useState(1);
  const [movTotalPages, setMovTotalPages] = useState(1);
  const [movProductFilter, setMovProductFilter] = useState('ALL');
  const [movTypeFilter, setMovTypeFilter] = useState('ALL');
  const [movSearch, setMovSearch] = useState('');

  // Product modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodForm, setProdForm] = useState({
    code: '',
    barcode: '',
    name: '',
    description: '',
    category: 'Coco',
    unit: 'Unidad',
    unitCost: '',
    retailPrice: '',
    wholesalePrice: '',
    initialStock: '0',
    minStock: '10',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
  });
  const [savingProduct, setSavingProduct] = useState(false);

  // Movement modal
  const [movModalOpen, setMovModalOpen] = useState(false);
  const [movForm, setMovForm] = useState({
    productId: '',
    type: 'PURCHASE' as 'PURCHASE' | 'ENTRY' | 'EXIT' | 'ADJUSTMENT',
    direction: 'IN' as 'IN' | 'OUT',
    quantity: '',
    unitCost: '',
    reference: '',
    notes: '',
    paymentMethod: 'CASH' as 'CASH' | 'TRANSFER' | 'CARD' | 'CREDIT',
    recordCashOutflow: true,
    allowNegativeOverride: false,
  });
  const [savingMov, setSavingMov] = useState(false);

  const loadProducts = async () => {
    setLoadingProducts(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (catFilter !== 'ALL') qs.set('category', catFilter);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (lowStockOnly) qs.set('lowStockOnly', 'true');

      const res = await apiRequest<{
        products: Product[];
        summary: typeof summary;
      }>(`/products?${qs.toString()}`);
      setProducts(res.products);
      setSummary(res.summary);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Error al cargar productos.'
      );
    } finally {
      setLoadingProducts(false);
    }
  };

  const loadMovements = async (pageToLoad = movPage) => {
    setMovLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(pageToLoad),
        pageSize: '15',
      });
      if (movProductFilter !== 'ALL') qs.set('productId', movProductFilter);
      if (movTypeFilter !== 'ALL') qs.set('type', movTypeFilter);
      if (movSearch.trim()) qs.set('q', movSearch.trim());

      const res = await apiRequest<{
        movements: InventoryMovement[];
        pagination: { page: number; totalPages: number };
      }>(`/inventory/movements?${qs.toString()}`);
      setMovements(res.movements);
      setMovPage(res.pagination.page);
      setMovTotalPages(res.pagination.totalPages);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Error al cargar movimientos.'
      );
    } finally {
      setMovLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, [q, catFilter, statusFilter, lowStockOnly]);

  useEffect(() => {
    if (tab === 'movements') {
      loadMovements(1);
    }
  }, [tab, movProductFilter, movTypeFilter, movSearch]);

  const openNewProduct = () => {
    setEditingProduct(null);
    setProdForm({
      code: '',
      barcode: '',
      name: '',
      description: '',
      category: 'Coco',
      unit: 'Unidad',
      unitCost: '',
      retailPrice: '',
      wholesalePrice: '',
      initialStock: '0',
      minStock: '10',
      status: 'ACTIVE',
    });
    setProductModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setProdForm({
      code: p.code,
      barcode: p.barcode || '',
      name: p.name,
      description: p.description,
      category: p.category,
      unit: p.unit,
      unitCost: String(p.unitCost),
      retailPrice: String(p.retailPrice),
      wholesalePrice: String(p.wholesalePrice),
      initialStock: String(p.stock),
      minStock: String(p.minStock),
      status: p.status,
    });
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProduct(true);
    try {
      const payload = {
        code: prodForm.code.trim(),
        barcode: prodForm.barcode.trim() || null,
        name: prodForm.name.trim(),
        description: prodForm.description.trim(),
        category: prodForm.category,
        unit: prodForm.unit,
        unitCost: Number(prodForm.unitCost),
        retailPrice: Number(prodForm.retailPrice),
        wholesalePrice: Number(prodForm.wholesalePrice),
        minStock: Number(prodForm.minStock),
        status: prodForm.status,
        ...(editingProduct ? {} : { initialStock: Number(prodForm.initialStock || 0) }),
      };

      if (editingProduct) {
        await apiRequest(`/products/${editingProduct.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('success', 'Producto actualizado correctamente.');
      } else {
        await apiRequest('/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('success', 'Producto registrado correctamente.');
      }
      setProductModalOpen(false);
      await loadProducts();
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Error al guardar producto.'
      );
    } finally {
      setSavingProduct(false);
    }
  };

  const openMovementModal = (product?: Product) => {
    const selected = product || products[0];
    setMovForm({
      productId: selected?.id || '',
      type: 'PURCHASE',
      direction: 'IN',
      quantity: '',
      unitCost: selected ? String(selected.unitCost) : '',
      reference: '',
      notes: '',
      paymentMethod: 'CASH',
      recordCashOutflow: true,
      allowNegativeOverride: false,
    });
    setMovModalOpen(true);
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMov(true);
    try {
      await apiRequest('/inventory/movements', {
        method: 'POST',
        body: JSON.stringify({
          productId: movForm.productId,
          type: movForm.type,
          direction: movForm.type === 'ADJUSTMENT' ? movForm.direction : undefined,
          quantity: Number(movForm.quantity),
          unitCost:
            movForm.type === 'PURCHASE' || (movForm.type === 'ENTRY' && movForm.unitCost)
              ? Number(movForm.unitCost)
              : undefined,
          reference: movForm.reference,
          notes: movForm.notes,
          paymentMethod: movForm.paymentMethod,
          recordCashOutflow: movForm.recordCashOutflow,
          allowNegativeOverride: movForm.allowNegativeOverride,
        }),
      });
      showToast('success', 'Movimiento de inventario registrado.');
      setMovModalOpen(false);
      await loadProducts();
      if (tab === 'movements') {
        await loadMovements(1);
      }
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Error al registrar movimiento.'
      );
    } finally {
      setSavingMov(false);
    }
  };

  const selectedMovProduct = products.find((p) => p.id === movForm.productId);

  return (
    <div className="space-y-6">
      {/* Top Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Total Productos
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {summary.totalProducts}
          </div>
          <div className="text-xs text-slate-500">
            {summary.activeProducts} activos en catálogo
          </div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Valor del Inventario
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">
            {formatMoney(summary.totalInventoryValue, c)}
          </div>
          <div className="text-xs text-slate-500">Costo total disponible</div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Alertas Stock Bajo
          </div>
          <div
            className={`mt-1 text-2xl font-bold ${
              summary.lowStockCount > 0 ? 'text-amber-600' : 'text-slate-900'
            }`}
          >
            {summary.lowStockCount}
          </div>
          <div className="text-xs text-slate-500">En o debajo del mínimo</div>
        </div>
        <div className="card p-4 flex flex-col justify-center gap-2">
          {canEdit ? (
            <>
              <button onClick={openNewProduct} className="btn-primary w-full py-2">
                <Plus className="h-4 w-4" />
                Nuevo Producto
              </button>
              <button
                onClick={() => openMovementModal()}
                disabled={products.length === 0}
                className="btn-secondary w-full py-2"
              >
                <ArrowUpDown className="h-4 w-4" />
                Registrar Movimiento
              </button>
            </>
          ) : (
            <div className="text-xs text-slate-500 text-center">
              Modo solo lectura (Rol Consulta)
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          onClick={() => setTab('products')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            tab === 'products'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Package className="h-4 w-4" />
          Catálogo y Existencias
        </button>
        <button
          onClick={() => setTab('movements')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            tab === 'movements'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="h-4 w-4" />
          Historial de Movimientos
        </button>
      </div>

      {tab === 'products' ? (
        <div className="card p-4 sm:p-5 space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar código o nombre..."
                className="input-field pl-9"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todas las categorías</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todos los estados</option>
              <option value="ACTIVE">Activos</option>
              <option value="INACTIVE">Inactivos</option>
            </select>
            <label className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Solo existencias bajas
            </label>
          </div>

          {/* Table */}
          {loadingProducts ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Cargando catálogo...
            </div>
          ) : products.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No se encontraron productos con los filtros aplicados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                    <th className="py-3 pr-3">Código / Producto</th>
                    <th className="py-3 px-2">Categoría</th>
                    <th className="py-3 px-2 text-right">Costo Unit.</th>
                    <th className="py-3 px-2 text-right">Precio Detalle</th>
                    <th className="py-3 px-2 text-right">Precio Mayor</th>
                    <th className="py-3 px-2 text-right">Existencia</th>
                    <th className="py-3 px-2 text-right">Valor Inv.</th>
                    <th className="py-3 px-2 text-center">Estado</th>
                    {canEdit && <th className="py-3 pl-2 text-right">Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="text-xs text-slate-500">
                          {p.code} · {p.unit}
                        </div>
                        {p.barcode && (
                          <div className="text-[11px] text-slate-400">
                            Barras: {p.barcode}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2">
                        <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {p.category}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        {formatMoney(p.unitCost, c)}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums font-medium">
                        {formatMoney(p.retailPrice, c)}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums text-sky-700 font-medium">
                        {formatMoney(p.wholesalePrice, c)}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        <div className="inline-flex items-center gap-1 font-semibold">
                          {p.isLowStock && (
                            <span title={`Mínimo: ${p.minStock}`}>
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                            </span>
                          )}
                          <span
                            className={
                              p.isLowStock ? 'text-amber-700' : 'text-slate-900'
                            }
                          >
                            {formatQty(p.stock)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Mín: {formatQty(p.minStock)}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums font-medium text-slate-800">
                        {formatMoney(p.inventoryValue, c)}
                      </td>
                      <td className="py-3 px-2 text-center">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            p.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {p.status === 'ACTIVE' ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="py-3 pl-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => openMovementModal(p)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                              title="Registrar entrada/salida/compra"
                            >
                              Mover
                            </button>
                            <button
                              onClick={() => openEditProduct(p)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                              title="Editar producto"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="card p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={movSearch}
                onChange={(e) => setMovSearch(e.target.value)}
                placeholder="Buscar referencia, nota o producto..."
                className="input-field pl-9"
              />
            </div>
            <select
              value={movProductFilter}
              onChange={(e) => setMovProductFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todos los productos</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
            <select
              value={movTypeFilter}
              onChange={(e) => setMovTypeFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todos los tipos</option>
              <option value="PURCHASE">Compra de Mercancía</option>
              <option value="ENTRY">Entrada</option>
              <option value="EXIT">Salida</option>
              <option value="ADJUSTMENT">Ajuste</option>
              <option value="SALE">Venta</option>
              <option value="RETURN_IN">Devolución</option>
              <option value="VOID_IN">Anulación</option>
            </select>
          </div>

          {movLoading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Cargando historial de movimientos...
            </div>
          ) : movements.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No existen movimientos registrados para este filtro.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                      <th className="py-3 pr-2">Fecha</th>
                      <th className="py-3 px-2">Producto</th>
                      <th className="py-3 px-2">Tipo</th>
                      <th className="py-3 px-2 text-right">Cantidad</th>
                      <th className="py-3 px-2 text-right">Saldo</th>
                      <th className="py-3 px-2 text-right">Costo Total</th>
                      <th className="py-3 px-2">Referencia / Notas</th>
                      <th className="py-3 pl-2">Responsable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {movements.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-2 text-xs text-slate-600 whitespace-nowrap">
                          {formatDateTime(m.createdAt)}
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="font-medium text-slate-900">
                            {m.productName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {m.productCode}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              m.direction === 'IN'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {MOVEMENT_TYPE_LABELS[m.type] || m.type}
                          </span>
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right tabular-nums font-semibold ${
                            m.direction === 'IN'
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {m.direction === 'IN' ? '+' : '-'}
                          {formatQty(m.quantity)} {m.productUnit}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-xs text-slate-600">
                          {formatQty(m.previousStock)} →{' '}
                          <strong className="text-slate-900">
                            {formatQty(m.newStock)}
                          </strong>
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums">
                          {formatMoney(m.totalCost, c)}
                        </td>
                        <td className="py-2.5 px-2 max-w-xs">
                          <div className="text-xs font-medium text-slate-800">
                            {m.reference || '—'}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {m.notes}
                          </div>
                        </td>
                        <td className="py-2.5 pl-2 text-xs text-slate-600">
                          {m.userName}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-600">
                <span>
                  Página {movPage} de {movTotalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={movPage <= 1}
                    onClick={() => loadMovements(movPage - 1)}
                    className="btn-secondary px-3 py-1 text-xs"
                  >
                    Anterior
                  </button>
                  <button
                    disabled={movPage >= movTotalPages}
                    onClick={() => loadMovements(movPage + 1)}
                    className="btn-secondary px-3 py-1 text-xs"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Product Modal */}
      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct ? 'Editar Producto' : 'Nuevo Producto'}
        subtitle="Las existencias se actualizan exclusivamente mediante movimientos de inventario o ventas."
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label-field">Código único *</label>
              <input
                type="text"
                required
                value={prodForm.code}
                onChange={(e) =>
                  setProdForm({ ...prodForm, code: e.target.value })
                }
                placeholder="COCO-003"
                className="input-field uppercase"
              />
            </div>
            <div>
              <label className="label-field">Categoría *</label>
              <select
                value={prodForm.category}
                onChange={(e) =>
                  setProdForm({ ...prodForm, category: e.target.value })
                }
                className="input-field"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label-field">Nombre del producto *</label>
            <input
              type="text"
              required
              value={prodForm.name}
              onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
              placeholder="Ej. Coco Seco Seleccionado"
              className="input-field"
            />
          </div>

          <div>
            <label className="label-field">Descripción</label>
            <input
              type="text"
              value={prodForm.description}
              onChange={(e) =>
                setProdForm({ ...prodForm, description: e.target.value })
              }
              className="input-field"
            />
          </div>

          <div>
            <label className="label-field">Código de barras (opcional)</label>
            <input
              type="text"
              value={prodForm.barcode}
              onChange={(e) =>
                setProdForm({ ...prodForm, barcode: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
              placeholder="Escanea o escribe el código del empaque"
              className="input-field"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Debe ser único. Puedes usar el código del empaque o uno interno.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label-field">Unidad de medida *</label>
              <select
                value={prodForm.unit}
                onChange={(e) =>
                  setProdForm({ ...prodForm, unit: e.target.value })
                }
                className="input-field"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-field">Costo unitario ({c}) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={prodForm.unitCost}
                onChange={(e) =>
                  setProdForm({ ...prodForm, unitCost: e.target.value })
                }
                className="input-field"
              />
            </div>
            <div>
              <label className="label-field">Estado</label>
              <select
                value={prodForm.status}
                onChange={(e) =>
                  setProdForm({
                    ...prodForm,
                    status: e.target.value as 'ACTIVE' | 'INACTIVE',
                  })
                }
                className="input-field"
              >
                <option value="ACTIVE">Activo</option>
                <option value="INACTIVE">Inactivo</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-field">Precio al detalle ({c}) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={prodForm.retailPrice}
                onChange={(e) =>
                  setProdForm({ ...prodForm, retailPrice: e.target.value })
                }
                className="input-field"
              />
            </div>
            <div>
              <label className="label-field">Precio al por mayor ({c}) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={prodForm.wholesalePrice}
                onChange={(e) =>
                  setProdForm({ ...prodForm, wholesalePrice: e.target.value })
                }
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!editingProduct && (
              <div>
                <label className="label-field">Existencia inicial</label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={prodForm.initialStock}
                  onChange={(e) =>
                    setProdForm({ ...prodForm, initialStock: e.target.value })
                  }
                  className="input-field"
                />
              </div>
            )}
            <div>
              <label className="label-field">Nivel mínimo de inventario *</label>
              <input
                type="number"
                step="0.001"
                min="0"
                required
                value={prodForm.minStock}
                onChange={(e) =>
                  setProdForm({ ...prodForm, minStock: e.target.value })
                }
                className="input-field"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={savingProduct} className="btn-primary">
              {savingProduct ? 'Guardando...' : 'Guardar Producto'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Movement Modal */}
      <Modal
        open={movModalOpen}
        onClose={() => setMovModalOpen(false)}
        title="Registrar Movimiento de Inventario"
        subtitle="Todos los movimientos conservan fecha, usuario responsable y saldo resultante."
      >
        <form onSubmit={handleSaveMovement} className="space-y-4">
          <div>
            <label className="label-field">Producto *</label>
            <select
              required
              value={movForm.productId}
              onChange={(e) => {
                const p = products.find((item) => item.id === e.target.value);
                setMovForm({
                  ...movForm,
                  productId: e.target.value,
                  unitCost: p ? String(p.unitCost) : '',
                });
              }}
              className="input-field"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name} (Disp: {formatQty(p.stock)} {p.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-field">Tipo de movimiento *</label>
              <select
                value={movForm.type}
                onChange={(e) =>
                  setMovForm({
                    ...movForm,
                    type: e.target.value as typeof movForm.type,
                  })
                }
                className="input-field"
              >
                <option value="PURCHASE">Compra de mercancía (+)</option>
                <option value="ENTRY">Entrada de inventario (+)</option>
                <option value="EXIT">Salida de inventario (-)</option>
                <option value="ADJUSTMENT">Ajuste de existencias (+/-)</option>
              </select>
            </div>

            {movForm.type === 'ADJUSTMENT' && (
              <div>
                <label className="label-field">Dirección del ajuste *</label>
                <select
                  value={movForm.direction}
                  onChange={(e) =>
                    setMovForm({
                      ...movForm,
                      direction: e.target.value as 'IN' | 'OUT',
                    })
                  }
                  className="input-field"
                >
                  <option value="IN">Sumar existencias (+)</option>
                  <option value="OUT">Restar existencias (-)</option>
                </select>
              </div>
            )}

            <div>
              <label className="label-field">
                Cantidad ({selectedMovProduct?.unit || 'Unid.'}) *
              </label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={movForm.quantity}
                onChange={(e) =>
                  setMovForm({ ...movForm, quantity: e.target.value })
                }
                className="input-field"
              />
            </div>
          </div>

          {movForm.type === 'PURCHASE' && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 space-y-3">
              <div className="text-xs text-sky-900 font-medium">
                Regla contable de inventario permanente: la compra incrementa el
                stock, recalcula el costo promedio ponderado y no se contabiliza como
                gasto operativo.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label-field">Costo unitario compra ({c}) *</label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    required
                    value={movForm.unitCost}
                    onChange={(e) =>
                      setMovForm({ ...movForm, unitCost: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-field">Método de pago</label>
                  <select
                    value={movForm.paymentMethod}
                    onChange={(e) =>
                      setMovForm({
                        ...movForm,
                        paymentMethod: e.target.value as typeof movForm.paymentMethod,
                      })
                    }
                    className="input-field"
                  >
                    <option value="CASH">Efectivo</option>
                    <option value="TRANSFER">Transferencia</option>
                    <option value="CARD">Tarjeta</option>
                    <option value="CREDIT">Crédito</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="label-field">Referencia / Comprobante</label>
            <input
              type="text"
              value={movForm.reference}
              onChange={(e) =>
                setMovForm({ ...movForm, reference: e.target.value })
              }
              placeholder="Ej. COMP-2026-014"
              className="input-field"
            />
          </div>

          <div>
            <label className="label-field">Observaciones *</label>
            <textarea
              required
              rows={2}
              value={movForm.notes}
              onChange={(e) => setMovForm({ ...movForm, notes: e.target.value })}
              placeholder="Detalle el motivo o proveedor del movimiento..."
              className="input-field"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setMovModalOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={savingMov} className="btn-primary">
              {savingMov ? 'Registrando...' : 'Confirmar Movimiento'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
