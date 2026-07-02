"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiGet, apiJson } from "@/lib/api";
import {
  DataTable, Field, fmtDate, fmtMoney, fmtQty, Modal, Pagination, StatusBadge,
} from "@/components/inventory-ui";
import { ArrowLeftRight, ClipboardList, Plus, RefreshCw } from "lucide-react";

type StockRow = {
  id: number; product_id: number; product: string; sku: string; unit: string;
  warehouse_id: number; warehouse: string; quantity: string; reserved: string;
  available: string; min_stock: string; cost_price: string; value: string;
};
type Movement = {
  id: number; product: string; warehouse: string; movement_type: string; quantity: string;
  unit_cost: string; balance_after: string; note: string | null; username: string | null; created_at: string;
};
type ExpiringBatch = { id: number; product: string; batch_number: string | null; quantity: string; expiry_date: string; days_left: number };
type WriteOffDoc = {
  id: number; number: string; warehouse: string; reason: string; total_cost: string; note: string | null;
  created_at: string; items: { product: string; quantity: string; unit_cost: string }[];
};
type CountDoc = { id: number; number: string; warehouse: string; status: string; created_at: string; completed_at: string | null };
type CountDetail = CountDoc & {
  items: { id: number; product: string; sku: string; expected_quantity: string; actual_quantity: string | null; difference: string | null }[];
};
type Warehouse = { id: number; name: string };
type ProductRef = { id: number; name: string; sku: string; unit: string };

const REASONS: Record<string, string> = { damage: "Порча", expiry: "Срок годности", loss: "Утеря", other: "Другое" };

export default function StockPage() {
  const [tab, setTab] = useState<"stock" | "movements" | "expiring" | "writeoffs" | "counts">("stock");
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");

  const [stock, setStock] = useState<{ items: StockRow[]; total: number } | null>(null);
  const [movements, setMovements] = useState<{ items: Movement[]; total: number } | null>(null);
  const [expiring, setExpiring] = useState<ExpiringBatch[]>([]);
  const [writeoffs, setWriteoffs] = useState<{ items: WriteOffDoc[]; total: number } | null>(null);
  const [counts, setCounts] = useState<CountDoc[]>([]);

  const [products, setProducts] = useState<ProductRef[]>([]);
  const [showTransfer, setShowTransfer] = useState(false);
  const [transfer, setTransfer] = useState({ product_id: "", from: "", to: "", quantity: "", note: "" });
  const [showWriteOff, setShowWriteOff] = useState(false);
  const [woForm, setWoForm] = useState({ warehouse_id: "", reason: "other", note: "" });
  const [woItems, setWoItems] = useState<{ product_id: string; quantity: string }[]>([{ product_id: "", quantity: "" }]);
  const [countDetail, setCountDetail] = useState<CountDetail | null>(null);
  const [actuals, setActuals] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError("");
    const params = new URLSearchParams({ page: String(page), per_page: "50" });
    if (warehouseFilter) params.set("warehouse_id", warehouseFilter);
    if (tab === "stock") {
      if (search) params.set("search", search);
      if (lowOnly) params.set("low_stock", "true");
      apiGet<{ items: StockRow[]; total: number }>(`/admin/stock?${params}`).then(setStock).catch(() => setError("Ошибка загрузки"));
    } else if (tab === "movements") {
      apiGet<{ items: Movement[]; total: number }>(`/admin/stock/movements?${params}`).then(setMovements).catch(() => setError("Ошибка загрузки"));
    } else if (tab === "expiring") {
      apiGet<ExpiringBatch[]>("/admin/stock/expiring?days=60").then(setExpiring).catch(() => setError("Ошибка загрузки"));
    } else if (tab === "writeoffs") {
      apiGet<{ items: WriteOffDoc[]; total: number }>(`/admin/writeoffs?${params}`).then(setWriteoffs).catch(() => setError("Ошибка загрузки"));
    } else {
      apiGet<CountDoc[]>("/admin/inventory-counts").then(setCounts).catch(() => setError("Ошибка загрузки"));
    }
  }, [tab, page, warehouseFilter, search, lowOnly]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    apiGet<Warehouse[]>("/admin/warehouses").then(ws => setWarehouses(ws)).catch(() => {});
    apiGet<{ items: ProductRef[] }>("/admin/inventory/products?per_page=200").then(r => setProducts(r.items)).catch(() => {});
  }, []);

  const doTransfer = async () => {
    setBusy(true);
    setError("");
    try {
      await apiJson("/admin/stock/transfer", "POST", {
        product_id: Number(transfer.product_id),
        from_warehouse_id: Number(transfer.from),
        to_warehouse_id: Number(transfer.to),
        quantity: Number(transfer.quantity),
        note: transfer.note || null,
      });
      setShowTransfer(false);
      load();
    } catch { setError("Перемещение не выполнено: проверьте доступный остаток"); }
    finally { setBusy(false); }
  };

  const doWriteOff = async () => {
    setBusy(true);
    setError("");
    try {
      await apiJson("/admin/writeoffs", "POST", {
        warehouse_id: Number(woForm.warehouse_id),
        reason: woForm.reason,
        note: woForm.note || null,
        items: woItems.filter(i => i.product_id && Number(i.quantity) > 0)
          .map(i => ({ product_id: Number(i.product_id), quantity: Number(i.quantity) })),
      });
      setShowWriteOff(false);
      setWoItems([{ product_id: "", quantity: "" }]);
      load();
    } catch { setError("Списание не выполнено: проверьте остатки"); }
    finally { setBusy(false); }
  };

  const startCount = async () => {
    if (!warehouseFilter) { setError("Выберите склад в фильтре, чтобы начать инвентаризацию"); return; }
    setBusy(true);
    try {
      const detail = await apiJson<CountDetail>(`/admin/inventory-counts?warehouse_id=${warehouseFilter}`, "POST");
      setCountDetail(detail);
      setActuals({});
      load();
    } catch { setError("Не удалось создать инвентаризацию"); }
    finally { setBusy(false); }
  };

  const openCount = async (c: CountDoc) => {
    try {
      const detail = await apiGet<CountDetail>(`/admin/inventory-counts/${c.id}`);
      setCountDetail(detail);
      setActuals(Object.fromEntries(detail.items.filter(i => i.actual_quantity !== null).map(i => [i.id, String(i.actual_quantity)])));
    } catch { setError("Не удалось открыть инвентаризацию"); }
  };

  const saveCount = async (complete: boolean) => {
    if (!countDetail) return;
    setBusy(true);
    setError("");
    try {
      const items = Object.entries(actuals)
        .filter(([, v]) => v !== "")
        .map(([id, v]) => ({ item_id: Number(id), actual_quantity: Number(v) }));
      if (items.length) await apiJson(`/admin/inventory-counts/${countDetail.id}`, "PATCH", { items });
      if (complete) await apiJson(`/admin/inventory-counts/${countDetail.id}/complete`, "POST");
      setCountDetail(null);
      load();
    } catch { setError("Не удалось сохранить инвентаризацию"); }
    finally { setBusy(false); }
  };

  return (
    <AppShell title="Склад" subtitle="Остатки, движение товара, списания и инвентаризация">
      <div className="inv-page">
        <div className="inv-tabs">
          {([
            ["stock", "Остатки"], ["movements", "Движение"], ["expiring", "Сроки годности"],
            ["writeoffs", "Списания"], ["counts", "Инвентаризация"],
          ] as const).map(([key, label]) => (
            <button key={key} className={`inv-tab${tab === key ? " active" : ""}`} onClick={() => { setTab(key); setPage(1); }}>
              {label}
            </button>
          ))}
        </div>

        {error && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 10 }}>{error}</div>}

        <div className="inv-toolbar">
          <select className="inv-select" value={warehouseFilter} onChange={e => { setWarehouseFilter(e.target.value); setPage(1); }}>
            <option value="">Все склады</option>
            {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          {tab === "stock" && (
            <>
              <input className="inv-input" placeholder="Поиск товара" style={{ width: 220 }}
                value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2)", cursor: "pointer" }}>
                <input type="checkbox" checked={lowOnly} onChange={e => { setLowOnly(e.target.checked); setPage(1); }} />
                Ниже минимума
              </label>
            </>
          )}
          <div className="spacer" />
          <button className="btn-ghost" onClick={load}><RefreshCw size={14} /></button>
          {tab === "stock" && (
            <button className="btn-secondary" onClick={() => setShowTransfer(true)}>
              <ArrowLeftRight size={14} /> Перемещение
            </button>
          )}
          {tab === "writeoffs" && (
            <button className="btn-primary" onClick={() => setShowWriteOff(true)}><Plus size={14} /> Списание</button>
          )}
          {tab === "counts" && (
            <button className="btn-primary" onClick={startCount} disabled={busy}>
              <ClipboardList size={14} /> Начать инвентаризацию
            </button>
          )}
        </div>

        {tab === "stock" && (
          <div className="inv-card">
            <DataTable
              columns={[
                { key: "product", title: "Товар", render: (r: StockRow) => (
                  <div>
                    <div style={{ color: "var(--text)", fontWeight: 600 }}>{r.product}</div>
                    <div className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{r.sku}</div>
                  </div>
                ) },
                { key: "warehouse", title: "Склад" },
                { key: "quantity", title: "Остаток", num: true, render: r => `${fmtQty(r.quantity)} ${r.unit}` },
                { key: "reserved", title: "Резерв", num: true, render: r => fmtQty(r.reserved) },
                { key: "available", title: "Доступно", num: true, render: r => {
                  const low = Number(r.min_stock) > 0 && Number(r.available) <= Number(r.min_stock);
                  return <strong style={{ color: low ? "#DC2626" : "var(--text)" }}>{fmtQty(r.available)}</strong>;
                } },
                { key: "value", title: "Стоимость", num: true, render: r => fmtMoney(r.value) },
              ]}
              rows={stock?.items ?? []}
              empty="Остатков нет"
            />
            <Pagination page={page} total={stock?.total ?? 0} perPage={50} onPage={setPage} />
          </div>
        )}

        {tab === "movements" && (
          <div className="inv-card">
            <DataTable
              columns={[
                { key: "created_at", title: "Дата", render: (m: Movement) => <span style={{ whiteSpace: "nowrap" }}>{fmtDate(m.created_at)}</span> },
                { key: "product", title: "Товар" },
                { key: "warehouse", title: "Склад" },
                { key: "movement_type", title: "Тип", render: m => <StatusBadge status={m.movement_type} /> },
                { key: "quantity", title: "Кол-во", num: true, render: m => (
                  <span style={{ color: Number(m.quantity) > 0 ? "#059669" : "#DC2626" }}>
                    {Number(m.quantity) > 0 ? "+" : ""}{fmtQty(m.quantity)}
                  </span>
                ) },
                { key: "balance_after", title: "Остаток", num: true, render: m => fmtQty(m.balance_after) },
                { key: "note", title: "Комментарий", render: m => <span style={{ fontSize: 12 }}>{m.note ?? "—"}</span> },
              ]}
              rows={movements?.items ?? []}
              empty="Движений нет"
            />
            <Pagination page={page} total={movements?.total ?? 0} perPage={50} onPage={setPage} />
          </div>
        )}

        {tab === "expiring" && (
          <div className="inv-card">
            <DataTable
              columns={[
                { key: "product", title: "Товар" },
                { key: "batch_number", title: "Партия", render: (b: ExpiringBatch) => <span className="mono">{b.batch_number ?? `#${b.id}`}</span> },
                { key: "quantity", title: "Остаток", num: true, render: b => fmtQty(b.quantity) },
                { key: "expiry_date", title: "Годен до" },
                { key: "days_left", title: "Осталось", num: true, render: b => (
                  <strong style={{ color: b.days_left <= 7 ? "#DC2626" : b.days_left <= 30 ? "#D97706" : "var(--text)" }}>
                    {b.days_left} дн.
                  </strong>
                ) },
              ]}
              rows={expiring}
              empty="Партий с истекающим сроком нет"
            />
          </div>
        )}

        {tab === "writeoffs" && (
          <div className="inv-card">
            <DataTable
              columns={[
                { key: "number", title: "Номер", render: (d: WriteOffDoc) => <span className="mono">{d.number}</span> },
                { key: "created_at", title: "Дата", render: d => fmtDate(d.created_at) },
                { key: "warehouse", title: "Склад" },
                { key: "reason", title: "Причина", render: d => REASONS[d.reason] ?? d.reason },
                { key: "items", title: "Позиции", render: d => (
                  <span style={{ fontSize: 12 }}>{d.items.map(i => `${i.product} × ${fmtQty(i.quantity)}`).join(", ")}</span>
                ) },
                { key: "total_cost", title: "Себестоимость", num: true, render: d => fmtMoney(d.total_cost) },
              ]}
              rows={writeoffs?.items ?? []}
              empty="Списаний нет"
            />
            <Pagination page={page} total={writeoffs?.total ?? 0} perPage={50} onPage={setPage} />
          </div>
        )}

        {tab === "counts" && (
          <div className="inv-card">
            <DataTable
              columns={[
                { key: "number", title: "Номер", render: (c: CountDoc) => <span className="mono">{c.number}</span> },
                { key: "warehouse", title: "Склад" },
                { key: "status", title: "Статус", render: c => <StatusBadge status={c.status} /> },
                { key: "created_at", title: "Создана", render: c => fmtDate(c.created_at) },
                { key: "completed_at", title: "Завершена", render: c => fmtDate(c.completed_at) },
              ]}
              rows={counts}
              onRowClick={openCount}
              empty="Инвентаризаций нет. Выберите склад и нажмите «Начать инвентаризацию»."
            />
          </div>
        )}

        {showTransfer && (
          <Modal title="Перемещение между складами" onClose={() => setShowTransfer(false)}
            footer={
              <>
                <button className="btn-secondary" onClick={() => setShowTransfer(false)}>Отмена</button>
                <button className="btn-primary" onClick={doTransfer}
                  disabled={busy || !transfer.product_id || !transfer.from || !transfer.to || !Number(transfer.quantity)}>
                  Переместить
                </button>
              </>
            }
          >
            <div className="form-grid">
              <Field label="Товар *" full>
                <select className="inv-select" value={transfer.product_id} onChange={e => setTransfer(t => ({ ...t, product_id: e.target.value }))}>
                  <option value="">—</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                </select>
              </Field>
              <Field label="Со склада *">
                <select className="inv-select" value={transfer.from} onChange={e => setTransfer(t => ({ ...t, from: e.target.value }))}>
                  <option value="">—</option>
                  {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </Field>
              <Field label="На склад *">
                <select className="inv-select" value={transfer.to} onChange={e => setTransfer(t => ({ ...t, to: e.target.value }))}>
                  <option value="">—</option>
                  {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </Field>
              <Field label="Количество *">
                <input className="inv-input" type="number" min="0" value={transfer.quantity}
                  onChange={e => setTransfer(t => ({ ...t, quantity: e.target.value }))} />
              </Field>
              <Field label="Комментарий">
                <input className="inv-input" value={transfer.note} onChange={e => setTransfer(t => ({ ...t, note: e.target.value }))} />
              </Field>
            </div>
          </Modal>
        )}

        {showWriteOff && (
          <Modal title="Новое списание" onClose={() => setShowWriteOff(false)} wide
            footer={
              <>
                <button className="btn-secondary" onClick={() => setShowWriteOff(false)}>Отмена</button>
                <button className="btn-danger" onClick={doWriteOff}
                  disabled={busy || !woForm.warehouse_id || !woItems.some(i => i.product_id && Number(i.quantity) > 0)}>
                  Списать
                </button>
              </>
            }
          >
            <div className="form-grid" style={{ marginBottom: 12 }}>
              <Field label="Склад *">
                <select className="inv-select" value={woForm.warehouse_id} onChange={e => setWoForm(f => ({ ...f, warehouse_id: e.target.value }))}>
                  <option value="">—</option>
                  {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </Field>
              <Field label="Причина">
                <select className="inv-select" value={woForm.reason} onChange={e => setWoForm(f => ({ ...f, reason: e.target.value }))}>
                  {Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label="Комментарий" full>
                <input className="inv-input" value={woForm.note} onChange={e => setWoForm(f => ({ ...f, note: e.target.value }))} />
              </Field>
            </div>
            {woItems.map((item, idx) => (
              <div key={idx} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                <select className="inv-select" style={{ flex: 1 }} value={item.product_id}
                  onChange={e => setWoItems(list => list.map((it, i) => i === idx ? { ...it, product_id: e.target.value } : it))}>
                  <option value="">Товар...</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                </select>
                <input className="inv-input" type="number" min="0" placeholder="Кол-во" style={{ width: 110 }} value={item.quantity}
                  onChange={e => setWoItems(list => list.map((it, i) => i === idx ? { ...it, quantity: e.target.value } : it))} />
                <button className="btn-ghost" onClick={() => setWoItems(list => list.filter((_, i) => i !== idx))}>✕</button>
              </div>
            ))}
            <button className="btn-secondary" onClick={() => setWoItems(list => [...list, { product_id: "", quantity: "" }])}>
              <Plus size={13} /> Позиция
            </button>
          </Modal>
        )}

        {countDetail && (
          <Modal title={`Инвентаризация ${countDetail.number} · ${countDetail.warehouse}`} onClose={() => setCountDetail(null)} wide
            footer={
              countDetail.status === "in_progress" ? (
                <>
                  <button className="btn-secondary" onClick={() => saveCount(false)} disabled={busy}>Сохранить черновик</button>
                  <button className="btn-primary" onClick={() => saveCount(true)} disabled={busy}>Завершить и скорректировать</button>
                </>
              ) : (
                <button className="btn-primary" onClick={() => setCountDetail(null)}>Закрыть</button>
              )
            }
          >
            <table className="inv-table">
              <thead>
                <tr><th>Товар</th><th className="num">Учет</th><th className="num">Факт</th><th className="num">Разница</th></tr>
              </thead>
              <tbody>
                {countDetail.items.map(i => {
                  const actual = actuals[i.id] ?? (i.actual_quantity !== null ? String(i.actual_quantity) : "");
                  const diff = actual === "" ? null : Number(actual) - Number(i.expected_quantity);
                  return (
                    <tr key={i.id}>
                      <td>
                        <div style={{ color: "var(--text)", fontWeight: 600 }}>{i.product}</div>
                        <div className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{i.sku}</div>
                      </td>
                      <td className="num">{fmtQty(i.expected_quantity)}</td>
                      <td className="num" style={{ width: 120 }}>
                        {countDetail.status === "in_progress" ? (
                          <input className="inv-input" type="number" min="0" style={{ width: 100, textAlign: "right" }}
                            value={actual}
                            onChange={e => setActuals(a => ({ ...a, [i.id]: e.target.value }))} />
                        ) : (
                          fmtQty(i.actual_quantity ?? 0)
                        )}
                      </td>
                      <td className="num" style={{ color: diff === null || diff === 0 ? "var(--text-3)" : diff > 0 ? "#059669" : "#DC2626" }}>
                        {diff === null ? "—" : `${diff > 0 ? "+" : ""}${fmtQty(diff)}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}
