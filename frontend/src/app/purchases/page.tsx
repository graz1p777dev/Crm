"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiGet, apiJson } from "@/lib/api";
import { DataTable, Field, fmtDate, fmtMoney, fmtQty, Modal, Pagination, StatusBadge } from "@/components/inventory-ui";
import { Plus, RefreshCw } from "lucide-react";

type PurchaseItem = {
  id: number; product_id: number; product: string; sku: string; unit: string;
  quantity: string; unit_price: string; received_quantity: string; batch_number: string | null;
  expiry_date: string | null; total: string;
};
type Purchase = {
  id: number; number: string; supplier: string; warehouse: string; status: string;
  expected_at: string | null; received_at: string | null; total_amount: string; note: string | null;
  created_at: string; items?: PurchaseItem[];
};
type Ref = { id: number; name: string };
type ProductRef = { id: number; name: string; sku: string; purchase_price: string; track_expiry: boolean };

type FormItem = { product_id: string; quantity: string; unit_price: string; batch_number: string; expiry_date: string };

const emptyItem: FormItem = { product_id: "", quantity: "", unit_price: "", batch_number: "", expiry_date: "" };

export default function PurchasesPage() {
  const [data, setData] = useState<{ items: Purchase[]; total: number } | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [suppliers, setSuppliers] = useState<Ref[]>([]);
  const [warehouses, setWarehouses] = useState<Ref[]>([]);
  const [products, setProducts] = useState<ProductRef[]>([]);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ supplier_id: "", warehouse_id: "", expected_at: "", note: "" });
  const [items, setItems] = useState<FormItem[]>([{ ...emptyItem }]);
  const [detail, setDetail] = useState<Purchase | null>(null);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), per_page: "50" });
    if (statusFilter) params.set("status", statusFilter);
    apiGet<{ items: Purchase[]; total: number }>(`/admin/purchases?${params}`)
      .then(setData)
      .catch(() => setError("Не удалось загрузить закупки"));
  }, [page, statusFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    apiGet<Ref[]>("/admin/suppliers").then(setSuppliers).catch(() => {});
    apiGet<Ref[]>("/admin/warehouses").then(setWarehouses).catch(() => {});
    apiGet<{ items: ProductRef[] }>("/admin/inventory/products?per_page=200").then(r => setProducts(r.items)).catch(() => {});
  }, []);

  const setItem = (idx: number, patch: Partial<FormItem>) =>
    setItems(list => list.map((it, i) => (i === idx ? { ...it, ...patch } : it)));

  const pickProduct = (idx: number, id: string) => {
    const p = products.find(x => String(x.id) === id);
    setItem(idx, { product_id: id, unit_price: p ? String(p.purchase_price) : "" });
  };

  const totalAmount = items.reduce((sum, i) => sum + Number(i.quantity || 0) * Number(i.unit_price || 0), 0);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await apiJson("/admin/purchases", "POST", {
        supplier_id: Number(form.supplier_id),
        warehouse_id: Number(form.warehouse_id),
        expected_at: form.expected_at || null,
        note: form.note || null,
        items: items.filter(i => i.product_id && Number(i.quantity) > 0).map(i => ({
          product_id: Number(i.product_id),
          quantity: Number(i.quantity),
          unit_price: Number(i.unit_price || 0),
          batch_number: i.batch_number || null,
          expiry_date: i.expiry_date || null,
        })),
      });
      setShowForm(false);
      setItems([{ ...emptyItem }]);
      setForm({ supplier_id: "", warehouse_id: "", expected_at: "", note: "" });
      load();
    } catch { setError("Не удалось создать закупку"); }
    finally { setBusy(false); }
  };

  const action = async (id: number, verb: "order" | "receive" | "cancel") => {
    setBusy(true);
    setError("");
    try {
      const updated = await apiJson<Purchase>(`/admin/purchases/${id}/${verb}`, "POST", verb === "receive" ? {} : undefined);
      setDetail(updated);
      load();
    } catch { setError("Операция не выполнена"); }
    finally { setBusy(false); }
  };

  const openDetail = async (p: Purchase) => {
    try { setDetail(await apiGet<Purchase>(`/admin/purchases/${p.id}`)); }
    catch { setError("Не удалось открыть закупку"); }
  };

  return (
    <AppShell title="Закупки" subtitle="Заказы поставщикам и приемка товара">
      <div className="inv-page">
        {error && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 10 }}>{error}</div>}

        <div className="inv-toolbar">
          <select className="inv-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">Все статусы</option>
            <option value="draft">Черновик</option>
            <option value="ordered">Заказано</option>
            <option value="received">Принято</option>
            <option value="cancelled">Отменено</option>
          </select>
          <div className="spacer" />
          <button className="btn-ghost" onClick={load}><RefreshCw size={14} /></button>
          <button className="btn-primary" onClick={() => setShowForm(true)}><Plus size={14} /> Закупка</button>
        </div>

        <div className="inv-card">
          <DataTable
            columns={[
              { key: "number", title: "Номер", render: (p: Purchase) => <span className="mono">{p.number}</span> },
              { key: "created_at", title: "Дата", render: p => fmtDate(p.created_at) },
              { key: "supplier", title: "Поставщик", render: p => <strong style={{ color: "var(--text)" }}>{p.supplier}</strong> },
              { key: "warehouse", title: "Склад" },
              { key: "status", title: "Статус", render: p => <StatusBadge status={p.status} /> },
              { key: "total_amount", title: "Сумма", num: true, render: p => <strong>{fmtMoney(p.total_amount)}</strong> },
            ]}
            rows={data?.items ?? []}
            onRowClick={openDetail}
            empty="Закупок нет"
          />
          <Pagination page={page} total={data?.total ?? 0} perPage={50} onPage={setPage} />
        </div>

        {showForm && (
          <Modal title="Новая закупка" onClose={() => setShowForm(false)} wide
            footer={
              <>
                <span style={{ marginRight: "auto", fontSize: 13, color: "var(--text-2)" }}>
                  Итого: <strong style={{ color: "var(--text)" }}>{fmtMoney(totalAmount)}</strong>
                </span>
                <button className="btn-secondary" onClick={() => setShowForm(false)}>Отмена</button>
                <button className="btn-primary" onClick={save}
                  disabled={busy || !form.supplier_id || !form.warehouse_id || !items.some(i => i.product_id && Number(i.quantity) > 0)}>
                  Создать
                </button>
              </>
            }
          >
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <Field label="Поставщик *">
                <select className="inv-select" value={form.supplier_id} onChange={e => setForm(f => ({ ...f, supplier_id: e.target.value }))}>
                  <option value="">—</option>
                  {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="Склад приемки *">
                <select className="inv-select" value={form.warehouse_id} onChange={e => setForm(f => ({ ...f, warehouse_id: e.target.value }))}>
                  <option value="">—</option>
                  {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </Field>
              <Field label="Ожидаемая дата">
                <input className="inv-input" type="date" value={form.expected_at} onChange={e => setForm(f => ({ ...f, expected_at: e.target.value }))} />
              </Field>
              <Field label="Комментарий">
                <input className="inv-input" value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
              </Field>
            </div>

            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-3)", textTransform: "uppercase", marginBottom: 6 }}>Позиции</div>
            {items.map((item, idx) => (
              <div key={idx} style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
                <select className="inv-select" style={{ flex: "2 1 200px" }} value={item.product_id} onChange={e => pickProduct(idx, e.target.value)}>
                  <option value="">Товар...</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                </select>
                <input className="inv-input" type="number" min="0" placeholder="Кол-во" style={{ width: 90 }}
                  value={item.quantity} onChange={e => setItem(idx, { quantity: e.target.value })} />
                <input className="inv-input" type="number" min="0" placeholder="Цена" style={{ width: 100 }}
                  value={item.unit_price} onChange={e => setItem(idx, { unit_price: e.target.value })} />
                <input className="inv-input" placeholder="Партия" style={{ width: 100 }}
                  value={item.batch_number} onChange={e => setItem(idx, { batch_number: e.target.value })} />
                <input className="inv-input" type="date" title="Срок годности" style={{ width: 140 }}
                  value={item.expiry_date} onChange={e => setItem(idx, { expiry_date: e.target.value })} />
                <button className="btn-ghost" onClick={() => setItems(list => list.filter((_, i) => i !== idx))}>✕</button>
              </div>
            ))}
            <button className="btn-secondary" onClick={() => setItems(list => [...list, { ...emptyItem }])}>
              <Plus size={13} /> Позиция
            </button>
          </Modal>
        )}

        {detail && (
          <Modal title={`Закупка ${detail.number}`} onClose={() => setDetail(null)} wide
            footer={
              <>
                {detail.status === "draft" && (
                  <>
                    <button className="btn-danger" onClick={() => action(detail.id, "cancel")} disabled={busy}>Отменить</button>
                    <button className="btn-secondary" onClick={() => action(detail.id, "order")} disabled={busy}>Отправить поставщику</button>
                    <button className="btn-primary" onClick={() => action(detail.id, "receive")} disabled={busy}>Принять на склад</button>
                  </>
                )}
                {detail.status === "ordered" && (
                  <>
                    <button className="btn-danger" onClick={() => action(detail.id, "cancel")} disabled={busy}>Отменить</button>
                    <button className="btn-primary" onClick={() => action(detail.id, "receive")} disabled={busy}>Принять на склад</button>
                  </>
                )}
                {(detail.status === "received" || detail.status === "cancelled") && (
                  <button className="btn-primary" onClick={() => setDetail(null)}>Закрыть</button>
                )}
              </>
            }
          >
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 14, fontSize: 13, color: "var(--text-2)" }}>
              <span>Поставщик: <strong style={{ color: "var(--text)" }}>{detail.supplier}</strong></span>
              <span>Склад: <strong style={{ color: "var(--text)" }}>{detail.warehouse}</strong></span>
              <StatusBadge status={detail.status} />
              {detail.received_at && <span>Принято: {fmtDate(detail.received_at)}</span>}
            </div>
            <table className="inv-table">
              <thead>
                <tr><th>Товар</th><th className="num">Кол-во</th><th className="num">Цена</th><th className="num">Сумма</th><th>Партия / срок</th></tr>
              </thead>
              <tbody>
                {(detail.items ?? []).map(i => (
                  <tr key={i.id}>
                    <td>
                      <div style={{ color: "var(--text)", fontWeight: 600 }}>{i.product}</div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{i.sku}</div>
                    </td>
                    <td className="num">{fmtQty(i.quantity)} {i.unit}</td>
                    <td className="num">{fmtMoney(i.unit_price)}</td>
                    <td className="num"><strong>{fmtMoney(i.total)}</strong></td>
                    <td style={{ fontSize: 12 }}>{[i.batch_number, i.expiry_date].filter(Boolean).join(" · ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ textAlign: "right", marginTop: 10, fontSize: 14 }}>
              Итого: <strong style={{ color: "var(--text)" }}>{fmtMoney(detail.total_amount)}</strong>
            </div>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}
