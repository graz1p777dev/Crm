"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiGet, apiJson } from "@/lib/api";
import { DataTable, Field, fmtDate, fmtMoney, Modal, StatusBadge } from "@/components/inventory-ui";
import { Plus, RefreshCw, Search } from "lucide-react";

type Supplier = {
  id: number; name: string; contact_person: string | null; phone: string | null; email: string | null;
  address: string | null; tax_id: string | null; payment_terms: string | null; notes: string | null;
  is_active: boolean; created_at: string | null;
  purchases?: { id: number; number: string; status: string; total_amount: string; created_at: string }[];
};

const emptyForm = { name: "", contact_person: "", phone: "", email: "", address: "", tax_id: "", payment_terms: "", notes: "" };

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [detail, setDetail] = useState<Supplier | null>(null);

  const load = useCallback(() => {
    const params = search ? `?search=${encodeURIComponent(search)}` : "";
    apiGet<Supplier[]>(`/admin/suppliers${params}`)
      .then(setSuppliers)
      .catch(() => setError("Не удалось загрузить поставщиков"));
  }, [search]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setBusy(true);
    setError("");
    const body = {
      name: form.name, contact_person: form.contact_person || null, phone: form.phone || null,
      email: form.email || null, address: form.address || null, tax_id: form.tax_id || null,
      payment_terms: form.payment_terms || null, notes: form.notes || null,
    };
    try {
      if (editing) await apiJson(`/admin/suppliers/${editing.id}`, "PATCH", body);
      else await apiJson("/admin/suppliers", "POST", body);
      setShowForm(false);
      load();
    } catch { setError("Не удалось сохранить поставщика"); }
    finally { setBusy(false); }
  };

  const openDetail = async (s: Supplier) => {
    try { setDetail(await apiGet<Supplier>(`/admin/suppliers/${s.id}`)); }
    catch { setError("Не удалось открыть карточку"); }
  };

  return (
    <AppShell title="Поставщики" subtitle="Контрагенты и история закупок">
      <div className="inv-page">
        {error && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 10 }}>{error}</div>}

        <div className="inv-toolbar">
          <div style={{ position: "relative" }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: 9, color: "var(--text-3)" }} />
            <input className="inv-input" placeholder="Название или телефон" style={{ paddingLeft: 30, width: 240 }}
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="spacer" />
          <button className="btn-ghost" onClick={load}><RefreshCw size={14} /></button>
          <button className="btn-primary" onClick={() => { setEditing(null); setForm(emptyForm); setShowForm(true); }}>
            <Plus size={14} /> Поставщик
          </button>
        </div>

        <div className="inv-card">
          <DataTable
            columns={[
              { key: "name", title: "Название", render: (s: Supplier) => <strong style={{ color: "var(--text)" }}>{s.name}</strong> },
              { key: "contact_person", title: "Контакт", render: s => s.contact_person ?? "—" },
              { key: "phone", title: "Телефон", render: s => <span className="mono" style={{ fontSize: 12 }}>{s.phone ?? "—"}</span> },
              { key: "payment_terms", title: "Условия оплаты", render: s => s.payment_terms ?? "—" },
              { key: "is_active", title: "Статус", render: s => <StatusBadge status={s.is_active ? "completed" : "cancelled"} /> },
            ]}
            rows={suppliers}
            onRowClick={openDetail}
            empty="Поставщиков нет"
          />
        </div>

        {showForm && (
          <Modal title={editing ? `Поставщик: ${editing.name}` : "Новый поставщик"} onClose={() => setShowForm(false)}
            footer={
              <>
                <button className="btn-secondary" onClick={() => setShowForm(false)}>Отмена</button>
                <button className="btn-primary" onClick={save} disabled={busy || !form.name}>Сохранить</button>
              </>
            }
          >
            <div className="form-grid">
              <Field label="Название *" full>
                <input className="inv-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </Field>
              <Field label="Контактное лицо">
                <input className="inv-input" value={form.contact_person} onChange={e => setForm(f => ({ ...f, contact_person: e.target.value }))} />
              </Field>
              <Field label="Телефон">
                <input className="inv-input" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
              </Field>
              <Field label="Email">
                <input className="inv-input" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
              </Field>
              <Field label="ИНН / Tax ID">
                <input className="inv-input" value={form.tax_id} onChange={e => setForm(f => ({ ...f, tax_id: e.target.value }))} />
              </Field>
              <Field label="Условия оплаты">
                <input className="inv-input" placeholder="Например: отсрочка 14 дней" value={form.payment_terms}
                  onChange={e => setForm(f => ({ ...f, payment_terms: e.target.value }))} />
              </Field>
              <Field label="Адрес">
                <input className="inv-input" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} />
              </Field>
              <Field label="Заметки" full>
                <textarea className="inv-textarea" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
              </Field>
            </div>
          </Modal>
        )}

        {detail && (
          <Modal title={detail.name} onClose={() => setDetail(null)} wide
            footer={
              <>
                <button className="btn-secondary" onClick={() => {
                  setDetail(null);
                  setEditing(detail);
                  setForm({
                    name: detail.name, contact_person: detail.contact_person ?? "", phone: detail.phone ?? "",
                    email: detail.email ?? "", address: detail.address ?? "", tax_id: detail.tax_id ?? "",
                    payment_terms: detail.payment_terms ?? "", notes: detail.notes ?? "",
                  });
                  setShowForm(true);
                }}>Редактировать</button>
                <button className="btn-primary" onClick={() => setDetail(null)}>Закрыть</button>
              </>
            }
          >
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 14, fontSize: 13, color: "var(--text-2)" }}>
              {detail.contact_person && <span>{detail.contact_person}</span>}
              {detail.phone && <span className="mono">{detail.phone}</span>}
              {detail.email && <span>{detail.email}</span>}
              {detail.payment_terms && <span>Оплата: {detail.payment_terms}</span>}
            </div>
            <h4 style={{ fontSize: 12, color: "var(--text-3)", textTransform: "uppercase", margin: "12px 0 6px" }}>Последние закупки</h4>
            <table className="inv-table">
              <thead><tr><th>Номер</th><th>Дата</th><th>Статус</th><th className="num">Сумма</th></tr></thead>
              <tbody>
                {(detail.purchases ?? []).map(p => (
                  <tr key={p.id}>
                    <td className="mono">{p.number}</td>
                    <td>{fmtDate(p.created_at)}</td>
                    <td><StatusBadge status={p.status} /></td>
                    <td className="num">{fmtMoney(p.total_amount)}</td>
                  </tr>
                ))}
                {!(detail.purchases ?? []).length && <tr><td colSpan={4} style={{ color: "var(--text-3)" }}>Закупок нет</td></tr>}
              </tbody>
            </table>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}
