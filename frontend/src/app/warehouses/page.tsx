"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiGet, apiJson } from "@/lib/api";
import { DataTable, Field, fmtMoney, Modal, StatusBadge } from "@/components/inventory-ui";
import { Plus, RefreshCw } from "lucide-react";

type Warehouse = {
  id: number; name: string; kind: string; address: string | null; is_active: boolean;
  stock_value: string; products_count: number;
};

const KINDS: Record<string, string> = { warehouse: "Склад", store: "Торговая точка" };

export default function WarehousesPage() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", kind: "warehouse", address: "" });
  const [editing, setEditing] = useState<Warehouse | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(() => {
    apiGet<Warehouse[]>("/admin/warehouses")
      .then(setWarehouses)
      .catch(() => setError("Не удалось загрузить склады"));
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setBusy(true);
    setError("");
    const body = { name: form.name, kind: form.kind, address: form.address || null };
    try {
      if (editing) await apiJson(`/admin/warehouses/${editing.id}`, "PATCH", body);
      else await apiJson("/admin/warehouses", "POST", body);
      setShowForm(false);
      load();
    } catch { setError("Не удалось сохранить склад (название должно быть уникальным)"); }
    finally { setBusy(false); }
  };

  return (
    <AppShell title="Склады" subtitle="Склады и торговые точки">
      <div className="inv-page">
        {error && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 10 }}>{error}</div>}

        <div className="inv-toolbar">
          <div className="spacer" />
          <button className="btn-ghost" onClick={load}><RefreshCw size={14} /></button>
          <button className="btn-primary" onClick={() => { setEditing(null); setForm({ name: "", kind: "warehouse", address: "" }); setShowForm(true); }}>
            <Plus size={14} /> Склад
          </button>
        </div>

        <div className="inv-card">
          <DataTable
            columns={[
              { key: "name", title: "Название", render: (w: Warehouse) => <strong style={{ color: "var(--text)" }}>{w.name}</strong> },
              { key: "kind", title: "Тип", render: w => KINDS[w.kind] ?? w.kind },
              { key: "address", title: "Адрес", render: w => w.address ?? "—" },
              { key: "products_count", title: "Позиций", num: true },
              { key: "stock_value", title: "Стоимость остатков", num: true, render: w => <strong>{fmtMoney(w.stock_value)}</strong> },
              { key: "is_active", title: "Статус", render: w => <StatusBadge status={w.is_active ? "completed" : "cancelled"} /> },
            ]}
            rows={warehouses}
            onRowClick={w => { setEditing(w); setForm({ name: w.name, kind: w.kind, address: w.address ?? "" }); setShowForm(true); }}
            empty="Складов нет. Создайте первый склад, чтобы вести остатки."
          />
        </div>

        {showForm && (
          <Modal title={editing ? `Склад: ${editing.name}` : "Новый склад"} onClose={() => setShowForm(false)}
            footer={
              <>
                <button className="btn-secondary" onClick={() => setShowForm(false)}>Отмена</button>
                <button className="btn-primary" onClick={save} disabled={busy || !form.name}>Сохранить</button>
              </>
            }
          >
            <div className="form-grid">
              <Field label="Название *">
                <input className="inv-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </Field>
              <Field label="Тип">
                <select className="inv-select" value={form.kind} onChange={e => setForm(f => ({ ...f, kind: e.target.value }))}>
                  <option value="warehouse">Склад</option>
                  <option value="store">Торговая точка</option>
                </select>
              </Field>
              <Field label="Адрес" full>
                <input className="inv-input" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} />
              </Field>
            </div>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}
