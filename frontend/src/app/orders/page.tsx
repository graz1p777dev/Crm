"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiGet, apiJson } from "@/lib/api";
import { DataTable, Field, fmtDate, fmtMoney, fmtQty, Modal, Pagination, StatusBadge } from "@/components/inventory-ui";
import { Plus, RefreshCw, ShoppingCart } from "lucide-react";

type OrderItem = { id: number; product: string; sku: string; unit: string; quantity: string; unit_price: string; total: string };
type Order = {
  id: number; number: string; customer: string | null; warehouse: string; status: string;
  payment_status: string; source: string; total_amount: string; delivery_address: string | null;
  note: string | null; created_at: string; items?: OrderItem[];
};
type SaleItemRow = { id: number; product: string; quantity: string; unit_price: string; unit_cost: string; total: string };
type Sale = {
  id: number; number: string; customer: string | null; warehouse: string; payment_method: string;
  total_amount: string; total_cost: string; profit: string; status: string; created_at: string; items?: SaleItemRow[];
};
type ReturnRow = { id: number; number: string; direction: string; warehouse: string; status: string; reason: string | null; total_amount: string; created_at: string };
type Ref = { id: number; name: string };
type ProductRef = { id: number; name: string; sku: string; retail_price: string };
type FormItem = { product_id: string; quantity: string; unit_price: string };

const NEXT_ACTIONS: Record<string, { status: string; label: string; kind: "primary" | "secondary" | "danger" }[]> = {
  new: [
    { status: "confirmed", label: "Подтвердить (резерв)", kind: "primary" },
    { status: "cancelled", label: "Отменить", kind: "danger" },
  ],
  confirmed: [
    { status: "paid", label: "Оплачен", kind: "secondary" },
    { status: "shipped", label: "Отгрузить (продажа)", kind: "primary" },
    { status: "cancelled", label: "Отменить", kind: "danger" },
  ],
  paid: [
    { status: "shipped", label: "Отгрузить (продажа)", kind: "primary" },
    { status: "cancelled", label: "Отменить", kind: "danger" },
  ],
  shipped: [{ status: "completed", label: "Завершить", kind: "primary" }],
};

const PAYMENTS: Record<string, string> = { cash: "Наличные", card: "Карта", transfer: "Перевод", mixed: "Смешанная" };

export default function OrdersPage() {
  const [tab, setTab] = useState<"orders" | "sales" | "returns">("orders");
  const [orders, setOrders] = useState<{ items: Order[]; total: number; status_counts?: Record<string, number> } | null>(null);
  const [sales, setSales] = useState<{ items: Sale[]; total: number } | null>(null);
  const [returns, setReturns] = useState<{ items: ReturnRow[]; total: number } | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [customers, setCustomers] = useState<Ref[]>([]);
  const [warehouses, setWarehouses] = useState<Ref[]>([]);
  const [products, setProducts] = useState<ProductRef[]>([]);

  const [showOrderForm, setShowOrderForm] = useState(false);
  const [showSaleForm, setShowSaleForm] = useState(false);
  const [form, setForm] = useState({ customer_id: "", warehouse_id: "", delivery_address: "", note: "", payment_method: "cash", discount: "0" });
  const [items, setItems] = useState<FormItem[]>([{ product_id: "", quantity: "", unit_price: "" }]);
  const [orderDetail, setOrderDetail] = useState<Order | null>(null);
  const [saleDetail, setSaleDetail] = useState<Sale | null>(null);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), per_page: "50" });
    if (tab === "orders") {
      if (statusFilter) params.set("status", statusFilter);
      apiGet<typeof orders>(`/admin/orders?${params}`).then(setOrders).catch(() => setError("Ошибка загрузки заказов"));
    } else if (tab === "sales") {
      apiGet<typeof sales>(`/admin/sales?${params}`).then(setSales).catch(() => setError("Ошибка загрузки продаж"));
    } else {
      apiGet<typeof returns>(`/admin/returns?${params}`).then(setReturns).catch(() => setError("Ошибка загрузки возвратов"));
    }
  }, [tab, page, statusFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    apiGet<{ items: Ref[] }>("/admin/customers?per_page=200").then(r => setCustomers(r.items)).catch(() => {});
    apiGet<Ref[]>("/admin/warehouses").then(setWarehouses).catch(() => {});
    apiGet<{ items: ProductRef[] }>("/admin/inventory/products?per_page=200").then(r => setProducts(r.items)).catch(() => {});
  }, []);

  const setItem = (idx: number, patch: Partial<FormItem>) =>
    setItems(list => list.map((it, i) => (i === idx ? { ...it, ...patch } : it)));

  const pickProduct = (idx: number, id: string) => {
    const p = products.find(x => String(x.id) === id);
    setItem(idx, { product_id: id, unit_price: p ? String(p.retail_price) : "" });
  };

  const totalAmount = items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unit_price || 0), 0) - Number(form.discount || 0);

  const validItems = () => items.filter(i => i.product_id && Number(i.quantity) > 0).map(i => ({
    product_id: Number(i.product_id), quantity: Number(i.quantity), unit_price: Number(i.unit_price || 0),
  }));

  const resetForm = () => {
    setForm({ customer_id: "", warehouse_id: "", delivery_address: "", note: "", payment_method: "cash", discount: "0" });
    setItems([{ product_id: "", quantity: "", unit_price: "" }]);
  };

  const createOrder = async () => {
    setBusy(true);
    setError("");
    try {
      await apiJson("/admin/orders", "POST", {
        customer_id: form.customer_id ? Number(form.customer_id) : null,
        warehouse_id: Number(form.warehouse_id),
        delivery_address: form.delivery_address || null,
        discount_amount: Number(form.discount || 0),
        note: form.note || null,
        items: validItems(),
      });
      setShowOrderForm(false);
      resetForm();
      load();
    } catch { setError("Не удалось создать заказ"); }
    finally { setBusy(false); }
  };

  const createSale = async () => {
    setBusy(true);
    setError("");
    try {
      await apiJson("/admin/sales", "POST", {
        customer_id: form.customer_id ? Number(form.customer_id) : null,
        warehouse_id: Number(form.warehouse_id),
        payment_method: form.payment_method,
        discount_amount: Number(form.discount || 0),
        note: form.note || null,
        items: validItems(),
      });
      setShowSaleForm(false);
      resetForm();
      setTab("sales");
    } catch { setError("Продажа не проведена: проверьте остатки"); }
    finally { setBusy(false); }
  };

  const changeStatus = async (order: Order, status: string) => {
    setBusy(true);
    setError("");
    try {
      const updated = await apiJson<Order>(`/admin/orders/${order.id}/status?status=${status}`, "POST");
      setOrderDetail(updated);
      load();
    } catch { setError("Не удалось изменить статус: проверьте остатки для резерва"); }
    finally { setBusy(false); }
  };

  const openOrder = async (o: Order) => {
    try { setOrderDetail(await apiGet<Order>(`/admin/orders/${o.id}`)); } catch { setError("Не удалось открыть заказ"); }
  };
  const openSale = async (s: Sale) => {
    try { setSaleDetail(await apiGet<Sale>(`/admin/sales/${s.id}`)); } catch { setError("Не удалось открыть продажу"); }
  };

  const itemsEditor = (
    <>
      <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-3)", textTransform: "uppercase", margin: "10px 0 6px" }}>Позиции</div>
      {items.map((item, idx) => (
        <div key={idx} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          <select className="inv-select" style={{ flex: 1 }} value={item.product_id} onChange={e => pickProduct(idx, e.target.value)}>
            <option value="">Товар...</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
          </select>
          <input className="inv-input" type="number" min="0" placeholder="Кол-во" style={{ width: 90 }}
            value={item.quantity} onChange={e => setItem(idx, { quantity: e.target.value })} />
          <input className="inv-input" type="number" min="0" placeholder="Цена" style={{ width: 100 }}
            value={item.unit_price} onChange={e => setItem(idx, { unit_price: e.target.value })} />
          <button className="btn-ghost" onClick={() => setItems(list => list.filter((_, i) => i !== idx))}>✕</button>
        </div>
      ))}
      <button className="btn-secondary" onClick={() => setItems(list => [...list, { product_id: "", quantity: "", unit_price: "" }])}>
        <Plus size={13} /> Позиция
      </button>
    </>
  );

  return (
    <AppShell title="Заказы и продажи" subtitle="Обработка заказов, POS-продажи и возвраты">
      <div className="inv-page">
        <div className="inv-tabs">
          <button className={`inv-tab${tab === "orders" ? " active" : ""}`} onClick={() => { setTab("orders"); setPage(1); }}>
            Заказы {orders ? `(${orders.total})` : ""}
          </button>
          <button className={`inv-tab${tab === "sales" ? " active" : ""}`} onClick={() => { setTab("sales"); setPage(1); }}>
            Продажи {sales ? `(${sales.total})` : ""}
          </button>
          <button className={`inv-tab${tab === "returns" ? " active" : ""}`} onClick={() => { setTab("returns"); setPage(1); }}>
            Возвраты {returns ? `(${returns.total})` : ""}
          </button>
        </div>

        {error && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 10 }}>{error}</div>}

        <div className="inv-toolbar">
          {tab === "orders" && (
            <select className="inv-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }}>
              <option value="">Все статусы</option>
              {["new", "confirmed", "paid", "shipped", "completed", "cancelled"].map(s => (
                <option key={s} value={s}>{s === "new" ? "Новый" : s === "confirmed" ? "Подтвержден" : s === "paid" ? "Оплачен" : s === "shipped" ? "Отгружен" : s === "completed" ? "Завершен" : "Отменен"}</option>
              ))}
            </select>
          )}
          <div className="spacer" />
          <button className="btn-ghost" onClick={load}><RefreshCw size={14} /></button>
          <button className="btn-secondary" onClick={() => { resetForm(); setShowSaleForm(true); }}>
            <ShoppingCart size={14} /> Быстрая продажа
          </button>
          <button className="btn-primary" onClick={() => { resetForm(); setShowOrderForm(true); }}>
            <Plus size={14} /> Заказ
          </button>
        </div>

        {tab === "orders" && (
          <div className="inv-card">
            <DataTable
              columns={[
                { key: "number", title: "Номер", render: (o: Order) => <span className="mono">{o.number}</span> },
                { key: "created_at", title: "Дата", render: o => fmtDate(o.created_at) },
                { key: "customer", title: "Клиент", render: o => o.customer ?? "—" },
                { key: "status", title: "Статус", render: o => <StatusBadge status={o.status} /> },
                { key: "payment_status", title: "Оплата", render: o => <StatusBadge status={o.payment_status} /> },
                { key: "total_amount", title: "Сумма", num: true, render: o => <strong>{fmtMoney(o.total_amount)}</strong> },
              ]}
              rows={orders?.items ?? []}
              onRowClick={openOrder}
              empty="Заказов нет"
            />
            <Pagination page={page} total={orders?.total ?? 0} perPage={50} onPage={setPage} />
          </div>
        )}

        {tab === "sales" && (
          <div className="inv-card">
            <DataTable
              columns={[
                { key: "number", title: "Номер", render: (s: Sale) => <span className="mono">{s.number}</span> },
                { key: "created_at", title: "Дата", render: s => fmtDate(s.created_at) },
                { key: "customer", title: "Клиент", render: s => s.customer ?? "—" },
                { key: "payment_method", title: "Оплата", render: s => PAYMENTS[s.payment_method] ?? s.payment_method },
                { key: "total_amount", title: "Сумма", num: true, render: s => <strong>{fmtMoney(s.total_amount)}</strong> },
                { key: "profit", title: "Прибыль", num: true, render: s => (
                  <span style={{ color: Number(s.profit) >= 0 ? "#059669" : "#DC2626", fontWeight: 600 }}>{fmtMoney(s.profit)}</span>
                ) },
                { key: "status", title: "Статус", render: s => <StatusBadge status={s.status} /> },
              ]}
              rows={sales?.items ?? []}
              onRowClick={openSale}
              empty="Продаж нет"
            />
            <Pagination page={page} total={sales?.total ?? 0} perPage={50} onPage={setPage} />
          </div>
        )}

        {tab === "returns" && (
          <div className="inv-card">
            <DataTable
              columns={[
                { key: "number", title: "Номер", render: (r: ReturnRow) => <span className="mono">{r.number}</span> },
                { key: "created_at", title: "Дата", render: r => fmtDate(r.created_at) },
                { key: "direction", title: "Направление", render: r => <StatusBadge status={r.direction} /> },
                { key: "warehouse", title: "Склад" },
                { key: "reason", title: "Причина", render: r => <span style={{ fontSize: 12 }}>{r.reason ?? "—"}</span> },
                { key: "total_amount", title: "Сумма", num: true, render: r => fmtMoney(r.total_amount) },
              ]}
              rows={returns?.items ?? []}
              empty="Возвратов нет. Возврат оформляется из карточки продажи."
            />
            <Pagination page={page} total={returns?.total ?? 0} perPage={50} onPage={setPage} />
          </div>
        )}

        {(showOrderForm || showSaleForm) && (
          <Modal
            title={showOrderForm ? "Новый заказ" : "Быстрая продажа (POS)"}
            onClose={() => { setShowOrderForm(false); setShowSaleForm(false); }}
            wide
            footer={
              <>
                <span style={{ marginRight: "auto", fontSize: 13, color: "var(--text-2)" }}>
                  Итого: <strong style={{ color: "var(--text)" }}>{fmtMoney(totalAmount)}</strong>
                </span>
                <button className="btn-secondary" onClick={() => { setShowOrderForm(false); setShowSaleForm(false); }}>Отмена</button>
                <button className="btn-primary" onClick={showOrderForm ? createOrder : createSale}
                  disabled={busy || !form.warehouse_id || !items.some(i => i.product_id && Number(i.quantity) > 0)}>
                  {showOrderForm ? "Создать заказ" : "Провести продажу"}
                </button>
              </>
            }
          >
            <div className="form-grid">
              <Field label="Клиент">
                <select className="inv-select" value={form.customer_id} onChange={e => setForm(f => ({ ...f, customer_id: e.target.value }))}>
                  <option value="">Без клиента</option>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Склад *">
                <select className="inv-select" value={form.warehouse_id} onChange={e => setForm(f => ({ ...f, warehouse_id: e.target.value }))}>
                  <option value="">—</option>
                  {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </Field>
              {showSaleForm && (
                <Field label="Способ оплаты">
                  <select className="inv-select" value={form.payment_method} onChange={e => setForm(f => ({ ...f, payment_method: e.target.value }))}>
                    {Object.entries(PAYMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Field>
              )}
              {showOrderForm && (
                <Field label="Адрес доставки">
                  <input className="inv-input" value={form.delivery_address} onChange={e => setForm(f => ({ ...f, delivery_address: e.target.value }))} />
                </Field>
              )}
              <Field label="Скидка">
                <input className="inv-input" type="number" min="0" value={form.discount} onChange={e => setForm(f => ({ ...f, discount: e.target.value }))} />
              </Field>
              <Field label="Комментарий">
                <input className="inv-input" value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
              </Field>
            </div>
            {itemsEditor}
          </Modal>
        )}

        {orderDetail && (
          <Modal title={`Заказ ${orderDetail.number}`} onClose={() => setOrderDetail(null)} wide
            footer={
              <>
                {(NEXT_ACTIONS[orderDetail.status] ?? []).map(a => (
                  <button key={a.status}
                    className={a.kind === "primary" ? "btn-primary" : a.kind === "danger" ? "btn-danger" : "btn-secondary"}
                    onClick={() => changeStatus(orderDetail, a.status)} disabled={busy}>
                    {a.label}
                  </button>
                ))}
                {!(NEXT_ACTIONS[orderDetail.status] ?? []).length && (
                  <button className="btn-primary" onClick={() => setOrderDetail(null)}>Закрыть</button>
                )}
              </>
            }
          >
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 14, fontSize: 13, color: "var(--text-2)", alignItems: "center" }}>
              <StatusBadge status={orderDetail.status} />
              <StatusBadge status={orderDetail.payment_status} />
              <span>Клиент: <strong style={{ color: "var(--text)" }}>{orderDetail.customer ?? "—"}</strong></span>
              <span>Склад: {orderDetail.warehouse}</span>
              {orderDetail.delivery_address && <span>Доставка: {orderDetail.delivery_address}</span>}
            </div>
            <table className="inv-table">
              <thead><tr><th>Товар</th><th className="num">Кол-во</th><th className="num">Цена</th><th className="num">Сумма</th></tr></thead>
              <tbody>
                {(orderDetail.items ?? []).map(i => (
                  <tr key={i.id}>
                    <td>{i.product} <span className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{i.sku}</span></td>
                    <td className="num">{fmtQty(i.quantity)} {i.unit}</td>
                    <td className="num">{fmtMoney(i.unit_price)}</td>
                    <td className="num"><strong>{fmtMoney(i.total)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ textAlign: "right", marginTop: 10, fontSize: 14 }}>
              Итого: <strong style={{ color: "var(--text)" }}>{fmtMoney(orderDetail.total_amount)}</strong>
            </div>
          </Modal>
        )}

        {saleDetail && (
          <Modal title={`Продажа ${saleDetail.number}`} onClose={() => setSaleDetail(null)} wide
            footer={<button className="btn-primary" onClick={() => setSaleDetail(null)}>Закрыть</button>}
          >
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 14, fontSize: 13, color: "var(--text-2)", alignItems: "center" }}>
              <StatusBadge status={saleDetail.status} />
              <span>Клиент: <strong style={{ color: "var(--text)" }}>{saleDetail.customer ?? "—"}</strong></span>
              <span>Оплата: {PAYMENTS[saleDetail.payment_method] ?? saleDetail.payment_method}</span>
              <span>{fmtDate(saleDetail.created_at)}</span>
            </div>
            <table className="inv-table">
              <thead><tr><th>Товар</th><th className="num">Кол-во</th><th className="num">Цена</th><th className="num">Себест.</th><th className="num">Сумма</th></tr></thead>
              <tbody>
                {(saleDetail.items ?? []).map(i => (
                  <tr key={i.id}>
                    <td>{i.product}</td>
                    <td className="num">{fmtQty(i.quantity)}</td>
                    <td className="num">{fmtMoney(i.unit_price)}</td>
                    <td className="num">{fmtMoney(i.unit_cost)}</td>
                    <td className="num"><strong>{fmtMoney(i.total)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 20, marginTop: 10, fontSize: 13 }}>
              <span>Выручка: <strong style={{ color: "var(--text)" }}>{fmtMoney(saleDetail.total_amount)}</strong></span>
              <span>Себестоимость: {fmtMoney(saleDetail.total_cost)}</span>
              <span>Прибыль: <strong style={{ color: Number(saleDetail.profit) >= 0 ? "#059669" : "#DC2626" }}>{fmtMoney(saleDetail.profit)}</strong></span>
            </div>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}
