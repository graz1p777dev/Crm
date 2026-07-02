"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiGet, apiJson } from "@/lib/api";
import { fmtDate, Pagination, StatusBadge } from "@/components/inventory-ui";
import { Bell, CheckCheck, RefreshCw, ScanSearch } from "lucide-react";

type Notification = {
  id: number; kind: string; title: string; body: string | null;
  entity_type: string | null; entity_id: number | null; is_read: boolean; created_at: string;
};

export default function NotificationsPage() {
  const [data, setData] = useState<{ items: Notification[]; total: number; unread: number } | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), per_page: "50" });
    if (unreadOnly) params.set("unread_only", "true");
    apiGet<{ items: Notification[]; total: number; unread: number }>(`/admin/notifications?${params}`)
      .then(setData)
      .catch(() => setError("Не удалось загрузить уведомления"));
  }, [page, unreadOnly]);

  useEffect(() => { load(); }, [load]);

  const markRead = async (n: Notification) => {
    if (n.is_read) return;
    try { await apiJson(`/admin/notifications/${n.id}/read`, "POST"); load(); } catch {}
  };

  const markAll = async () => {
    setBusy(true);
    try { await apiJson("/admin/notifications/read-all", "POST"); load(); }
    finally { setBusy(false); }
  };

  const scan = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await apiJson<{ created: number }>("/admin/notifications/scan", "POST");
      setError(r.created ? "" : "");
      load();
    } catch { setError("Не удалось выполнить проверку складов"); }
    finally { setBusy(false); }
  };

  return (
    <AppShell title="Уведомления" subtitle="Низкие остатки, сроки годности, заказы и системные события">
      <div className="inv-page">
        {error && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 10 }}>{error}</div>}

        <div className="inv-toolbar">
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2)", cursor: "pointer" }}>
            <input type="checkbox" checked={unreadOnly} onChange={e => { setUnreadOnly(e.target.checked); setPage(1); }} />
            Только непрочитанные {data ? `(${data.unread})` : ""}
          </label>
          <div className="spacer" />
          <button className="btn-ghost" onClick={load}><RefreshCw size={14} /></button>
          <button className="btn-secondary" onClick={scan} disabled={busy} title="Проверить низкие остатки и сроки годности">
            <ScanSearch size={14} /> Проверить склады
          </button>
          <button className="btn-primary" onClick={markAll} disabled={busy || !data?.unread}>
            <CheckCheck size={14} /> Прочитать все
          </button>
        </div>

        <div className="inv-card">
          {!data?.items.length ? (
            <div style={{ padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
              <Bell size={28} style={{ marginBottom: 8, opacity: .4 }} />
              <div>Уведомлений нет</div>
            </div>
          ) : (
            <div>
              {data.items.map(n => (
                <div key={n.id} onClick={() => markRead(n)}
                  style={{
                    display: "flex", gap: 12, alignItems: "flex-start", padding: "12px 16px",
                    borderBottom: "1px solid var(--border)", cursor: n.is_read ? "default" : "pointer",
                    background: n.is_read ? "transparent" : "rgba(37,99,235,0.04)",
                  }}>
                  <div style={{ marginTop: 3 }}>
                    <span className="dot" style={{
                      width: 8, height: 8, borderRadius: 99, display: "inline-block",
                      background: n.is_read ? "var(--border)" : "var(--primary)",
                    }} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <StatusBadge status={n.kind} />
                      <strong style={{ fontSize: 13, color: "var(--text)" }}>{n.title}</strong>
                    </div>
                    {n.body && <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 3 }}>{n.body}</div>}
                  </div>
                  <span style={{ fontSize: 11, color: "var(--text-3)", whiteSpace: "nowrap" }}>{fmtDate(n.created_at)}</span>
                </div>
              ))}
              <Pagination page={page} total={data.total} perPage={50} onPage={setPage} />
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
