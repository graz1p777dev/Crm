"use client";

import { X } from "lucide-react";
import { ReactNode } from "react";

// ── Форматирование ────────────────────────────────────────────────────────────

export function fmtMoney(v: unknown): string {
  const n = Number(v ?? 0);
  return n.toLocaleString("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function fmtQty(v: unknown): string {
  const n = Number(v ?? 0);
  return n.toLocaleString("ru-RU", { maximumFractionDigits: 3 });
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit" }) +
    " " + d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

// ── Статусы ───────────────────────────────────────────────────────────────────

const STATUS_STYLES: Record<string, { label: string; color: string; bg: string }> = {
  draft: { label: "Черновик", color: "var(--text-3)", bg: "rgba(128,128,128,.12)" },
  ordered: { label: "Заказано", color: "#2563EB", bg: "rgba(37,99,235,.1)" },
  received: { label: "Принято", color: "#059669", bg: "rgba(5,150,105,.1)" },
  cancelled: { label: "Отменено", color: "#DC2626", bg: "rgba(220,38,38,.1)" },
  new: { label: "Новый", color: "#2563EB", bg: "rgba(37,99,235,.1)" },
  confirmed: { label: "Подтвержден", color: "#7C3AED", bg: "rgba(124,58,237,.1)" },
  paid: { label: "Оплачен", color: "#059669", bg: "rgba(5,150,105,.1)" },
  shipped: { label: "Отгружен", color: "#D97706", bg: "rgba(217,119,6,.1)" },
  completed: { label: "Завершен", color: "#059669", bg: "rgba(5,150,105,.1)" },
  refunded: { label: "Возврат", color: "#DC2626", bg: "rgba(220,38,38,.1)" },
  in_progress: { label: "В работе", color: "#D97706", bg: "rgba(217,119,6,.1)" },
  unpaid: { label: "Не оплачен", color: "#DC2626", bg: "rgba(220,38,38,.1)" },
  partial: { label: "Частично", color: "#D97706", bg: "rgba(217,119,6,.1)" },
  from_customer: { label: "От клиента", color: "#2563EB", bg: "rgba(37,99,235,.1)" },
  to_supplier: { label: "Поставщику", color: "#D97706", bg: "rgba(217,119,6,.1)" },
  low_stock: { label: "Остаток", color: "#DC2626", bg: "rgba(220,38,38,.1)" },
  expiry: { label: "Срок", color: "#D97706", bg: "rgba(217,119,6,.1)" },
  order: { label: "Заказ", color: "#2563EB", bg: "rgba(37,99,235,.1)" },
  system: { label: "Система", color: "var(--text-3)", bg: "rgba(128,128,128,.12)" },
  receipt: { label: "Приход", color: "#059669", bg: "rgba(5,150,105,.1)" },
  sale: { label: "Продажа", color: "#2563EB", bg: "rgba(37,99,235,.1)" },
  writeoff: { label: "Списание", color: "#DC2626", bg: "rgba(220,38,38,.1)" },
  return_in: { label: "Возврат от клиента", color: "#7C3AED", bg: "rgba(124,58,237,.1)" },
  return_out: { label: "Возврат поставщику", color: "#D97706", bg: "rgba(217,119,6,.1)" },
  transfer_in: { label: "Перемещение +", color: "#059669", bg: "rgba(5,150,105,.1)" },
  transfer_out: { label: "Перемещение −", color: "#D97706", bg: "rgba(217,119,6,.1)" },
  adjustment: { label: "Корректировка", color: "var(--text-3)", bg: "rgba(128,128,128,.12)" },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? { label: status, color: "var(--text-3)", bg: "rgba(128,128,128,.12)" };
  return <span className="status-badge" style={{ color: s.color, background: s.bg }}>{s.label}</span>;
}

// ── Модалка ───────────────────────────────────────────────────────────────────

export function Modal({ title, onClose, children, footer, wide }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal${wide ? " modal-wide" : ""}`} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button className="btn-ghost" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

// ── Поля форм ─────────────────────────────────────────────────────────────────

export function Field({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <div className={`inv-field${full ? " full" : ""}`}>
      <label className="inv-label">{label}</label>
      {children}
    </div>
  );
}

// ── Таблица ───────────────────────────────────────────────────────────────────

export type Column<T> = {
  key: string;
  title: string;
  num?: boolean;
  render?: (row: T) => ReactNode;
};

export function DataTable<T extends { id: number }>({ columns, rows, onRowClick, empty }: {
  columns: Column<T>[];
  rows: T[];
  onRowClick?: (row: T) => void;
  empty?: string;
}) {
  if (!rows.length) {
    return <div className="empty" style={{ padding: 32, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
      {empty ?? "Нет данных"}
    </div>;
  }
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="inv-table">
        <thead>
          <tr>{columns.map(c => <th key={c.key} className={c.num ? "num" : ""}>{c.title}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id} className={onRowClick ? "clickable" : ""} onClick={() => onRowClick?.(row)}>
              {columns.map(c => (
                <td key={c.key} className={c.num ? "num" : ""}>
                  {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Пагинация ─────────────────────────────────────────────────────────────────

export function Pagination({ page, total, perPage, onPage }: {
  page: number; total: number; perPage: number; onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  if (pages <= 1) return null;
  return (
    <div className="inv-pagination">
      <button className="btn-ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>←</button>
      <span>{page} / {pages} · {total} записей</span>
      <button className="btn-ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>→</button>
    </div>
  );
}
