"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiGet, apiJson } from "@/lib/api";
import { DataTable, Field, fmtDate, fmtMoney, Modal, Pagination, StatusBadge } from "@/components/inventory-ui";
import { Plus, RefreshCw, Search } from "lucide-react";

type Customer = {
  id: number; name: string; phone: string | null; email: string | null; address: string | null;
  notes: string | null; discount_percent: string; client_id: number | null; is_active: boolean; created_at: string | null;
  orders?: { id: number; number: string; status: string; total_amount: string; created_at: string }[];
  sales?: { id: number; number: string; total_amount: string; profit: string; created_at: string }[];
  total_purchases?: string;
};

const emptyForm = { name: "", phone: "", email: "", address: "", notes: "", discount_percent: "0" };

export default function CustomersPage() {
  const [data, setData] = useState<{ items: Customer[]; total: number } | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [detail, setDetail] = useState<Customer | null>(null);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), per_page: "50" });
    if (search) params.set("search", search);
    apiGet<{ items: Customer[]; total: number }>(`/admin/customers?${params}`)
      .then(setData)
      .catch(() => setError("Не удалось загрузить клиентов"));
  }, [page, search]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setBusy(true);
    setError("");
    const body = {
      name: form.name, phone: form.phone || null, email: form.email || null,
      address: form.address || null, notes: form.notes || null,
      discount_percent: Number(form.discount_percent || 0),
    };
    try {
      if (editing) await apiJson(`/admin/customers/${editing.id}`, "PATCH", body);
      else await apiJson("/admin/customers", "POST", body);
      setShowForm(false);
      load();
    } catch { setError("Не удалось сохранить клиента"); }
    finally { setBusy(false); }
  };

  const openDetail = async (c: Customer) => {
    try { setDetail(await apiGet<Customer>(`/admin/customers/${c.id}`)); }
    catch { setError("Не удалось открыть карточку"); }
  };

  return (
    <AppShell title="Клиенты" subtitle="База покупателей и история продаж">
      <div className="inv-page">
        {error && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 10 }}>{error}</div>}

        <div className="inv-toolbar">
          <div style={{ position: "relative" }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: 9, color: "var(--text-3)" }} />
            <input className="inv-input" placeholder="Имя, телефон, email" style={{ paddingLeft: 30, width: 260 }}
              value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <div className="spacer" />
          <button className="btn-ghost" onClick={load}><RefreshCw size={14} /></button>
          <button className="btn-primary" onClick={() => { setEditing(null); setForm(emptyForm); setShowForm(true); }}>
            <Plus size={14} /> Клиент
          </button>
        </div>

        <div className="inv-card">
          <DataTable
            columns={[
              { key: "name", title: "Имя", render: (c: Customer) => <strong style={{ color: "var(--text)" }}>{c.name}</strong> },
              { key: "phone", title: "Телефон", render: c => <span className="mono" style={{ fontSize: 12 }}>{c.phone ?? "—"}</span> },
              { key: "email", title: "Email", render: c => c.email ?? "—" },
              { key: "discount_percent", title: "Скидка", num: true, render: c => `${Number(c.discount_percent)}%` },
              { key: "client_id", title: "CRM", render: c => c.client_id
                ? <StatusBadge status="completed" />
                : <span style={{ color: "var(--text-3)", fontSize: 12 }}>—</span> },
            ]}
            rows={data?.items ?? []}
            onRowClick={openDetail}
            empty="Клиентов нет"
          />
          <Pagination page={page} total={data?.total ?? 0} perPage={50} onPage={setPage} />
        </div>

        {showForm && (
          <Modal title={editing ? `Клиент: ${editing.name}` : "Новый клиент"} onClose={() => setShowForm(false)}
            footer={
              <>
                <button className="btn-secondary" onClick={() => setShowForm(false)}>Отмена</button>
                <button className="btn-primary" onClick={save} disabled={busy || !form.name}>Сохранить</button>
              </>
            }
          >
            <div className="form-grid">
              <Field label="Имя *" full>
                <input className="inv-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </Field>
              <Field label="Телефон">
                <input className="inv-input" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
              </Field>
              <Field label="Email">
                <input className="inv-input" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
              </Field>
              <Field label="Скидка, %">
                <input className="inv-input" type="number" min="0" max="100" value={form.discount_percent}
                  onChange={e => setForm(f => ({ ...f, discount_percent: e.target.value }))} />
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
                    name: detail.name, phone: detail.phone ?? "", email: detail.email ?? "",
                    address: detail.address ?? "", notes: detail.notes ?? "",
                    discount_percent: String(detail.discount_percent),
                  });
                  setShowForm(true);
                }}>Редактировать</button>
                <button className="btn-primary" onClick={() => setDetail(null)}>Закрыть</button>
              </>
            }
          >
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 14, fontSize: 13, color: "var(--text-2)" }}>
              {detail.phone && <span className="mono">{detail.phone}</span>}
              {detail.email && <span>{detail.email}</span>}
              <span>Скидка: {Number(detail.discount_percent)}%</span>
              <span>Всего покупок: <strong style={{ color: "var(--text)" }}>{fmtMoney(detail.total_purchases)}</strong></span>
            </div>
            {detail.notes && <p style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 12 }}>{detail.notes}</p>}

            <h4 style={{ fontSize: 12, color: "var(--text-3)", textTransform: "uppercase", margin: "12px 0 6px" }}>Заказы</h4>
            <table className="inv-table">
              <thead><tr><th>Номер</th><th>Дата</th><th>Статус</th><th className="num">Сумма</th></tr></thead>
              <tbody>
                {(detail.orders ?? []).map(o => (
                  <tr key={o.id}>
                    <td className="mono">{o.number}</td>
                    <td>{fmtDate(o.created_at)}</td>
                    <td><StatusBadge status={o.status} /></td>
                    <td className="num">{fmtMoney(o.total_amount)}</td>
                  </tr>
                ))}
                {!(detail.orders ?? []).length && <tr><td colSpan={4} style={{ color: "var(--text-3)" }}>Заказов нет</td></tr>}
              </tbody>
            </table>

            <h4 style={{ fontSize: 12, color: "var(--text-3)", textTransform: "uppercase", margin: "14px 0 6px" }}>Продажи</h4>
            <table className="inv-table">
              <thead><tr><th>Номер</th><th>Дата</th><th className="num">Сумма</th><th className="num">Прибыль</th></tr></thead>
              <tbody>
                {(detail.sales ?? []).map(s => (
                  <tr key={s.id}>
                    <td className="mono">{s.number}</td>
                    <td>{fmtDate(s.created_at)}</td>
                    <td className="num">{fmtMoney(s.total_amount)}</td>
                    <td className="num" style={{ color: "#059669" }}>{fmtMoney(s.profit)}</td>
                  </tr>
                ))}
                {!(detail.sales ?? []).length && <tr><td colSpan={4} style={{ color: "var(--text-3)" }}>Продаж нет</td></tr>}
              </tbody>
            </table>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}
