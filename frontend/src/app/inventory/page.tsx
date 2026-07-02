"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { apiGet } from "@/lib/api";
import { fmtMoney, fmtQty } from "@/components/inventory-ui";
import { RefreshCw } from "lucide-react";

type Dashboard = {
  sales_today: { count: number; revenue: string; profit: string };
  sales_week: { count: number; revenue: string; profit: string };
  sales_month: { count: number; revenue: string; profit: string };
  stock_value_cost: string;
  stock_value_retail: string;
  low_stock_count: number;
  orders_by_status: Record<string, number>;
  active_orders: number;
  writeoffs_month_cost: string;
  customers_total: number;
  products_total: number;
};
type SeriesPoint = { date: string; count: number; revenue: string; profit: string };
type TopProduct = { product_id: number; name: string; sku: string; quantity: string; revenue: string; profit: string };

function Metric({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: string }) {
  return (
    <div style={{ background: "var(--bg-2)", border: "1px solid var(--border)", borderRadius: 12, padding: "14px 18px", flex: "1 1 160px" }}>
      <div style={{ fontSize: 11, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: ".04em" }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: accent ?? "var(--text)", marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function BarChart({ points }: { points: SeriesPoint[] }) {
  if (!points.length) return <div style={{ color: "var(--text-3)", fontSize: 13, padding: 24, textAlign: "center" }}>Продаж за период нет</div>;
  const max = Math.max(...points.map(p => Number(p.revenue)), 1);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 140, padding: "8px 4px" }}>
      {points.map(p => (
        <div key={p.date} title={`${p.date}: ${fmtMoney(p.revenue)} (${p.count} продаж, прибыль ${fmtMoney(p.profit)})`}
          style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", height: "100%" }}>
          <div style={{
            height: `${Math.max(3, (Number(p.revenue) / max) * 100)}%`,
            background: "var(--primary)", borderRadius: "3px 3px 0 0", opacity: .85, minWidth: 4,
          }} />
        </div>
      ))}
    </div>
  );
}

export default function InventoryDashboardPage() {
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [series, setSeries] = useState<SeriesPoint[]>([]);
  const [top, setTop] = useState<TopProduct[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    apiGet<Dashboard>("/admin/inventory-analytics/dashboard").then(setDash).catch(() => setError("Не удалось загрузить аналитику"));
    apiGet<SeriesPoint[]>("/admin/inventory-analytics/sales-series?days=30").then(setSeries).catch(() => {});
    apiGet<TopProduct[]>("/admin/inventory-analytics/top-products?days=30").then(setTop).catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <AppShell title="Товароучёт · Обзор" subtitle="Продажи, прибыль, склад и заказы">
      <div className="inv-page">
        {error && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 10 }}>{error}</div>}

        <div className="inv-toolbar">
          <div className="spacer" />
          <button className="btn-ghost" onClick={load}><RefreshCw size={14} /></button>
        </div>

        {dash && (
          <>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
              <Metric label="Выручка сегодня" value={fmtMoney(dash.sales_today.revenue)} sub={`${dash.sales_today.count} продаж`} />
              <Metric label="Прибыль сегодня" value={fmtMoney(dash.sales_today.profit)} accent="#059669" />
              <Metric label="Выручка за 30 дней" value={fmtMoney(dash.sales_month.revenue)} sub={`${dash.sales_month.count} продаж`} />
              <Metric label="Прибыль за 30 дней" value={fmtMoney(dash.sales_month.profit)} accent="#059669" />
            </div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
              <Metric label="Остатки (себестоимость)" value={fmtMoney(dash.stock_value_cost)} sub={`в ценах продажи: ${fmtMoney(dash.stock_value_retail)}`} />
              <Metric label="Активные заказы" value={String(dash.active_orders)} />
              <Metric label="Ниже минимума" value={String(dash.low_stock_count)} accent={dash.low_stock_count ? "#DC2626" : undefined} sub="товаров" />
              <Metric label="Списания за месяц" value={fmtMoney(dash.writeoffs_month_cost)} accent="#D97706" />
              <Metric label="Товары" value={String(dash.products_total)} sub={`клиентов: ${dash.customers_total}`} />
            </div>
          </>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
          <div className="inv-card">
            <div className="inv-card-header"><span className="inv-card-title">Выручка по дням · 30 дней</span></div>
            <BarChart points={series} />
          </div>
          <div className="inv-card">
            <div className="inv-card-header"><span className="inv-card-title">Топ товаров · 30 дней</span></div>
            <table className="inv-table">
              <tbody>
                {top.map((p, i) => (
                  <tr key={p.product_id}>
                    <td style={{ width: 24, color: "var(--text-3)" }}>{i + 1}</td>
                    <td>
                      <div style={{ color: "var(--text)", fontWeight: 600, fontSize: 12 }}>{p.name}</div>
                      <div style={{ fontSize: 11, color: "var(--text-3)" }}>{fmtQty(p.quantity)} шт · прибыль {fmtMoney(p.profit)}</div>
                    </td>
                    <td className="num"><strong>{fmtMoney(p.revenue)}</strong></td>
                  </tr>
                ))}
                {!top.length && <tr><td style={{ color: "var(--text-3)", padding: 20 }}>Продаж пока нет</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
