import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { apiGet } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Card, Empty, ErrorText, fmtMoney, fmtQty, Metric, Row, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type Dashboard = {
  sales_today: { count: number; revenue: string; profit: string };
  sales_week: { count: number; revenue: string; profit: string };
  sales_month: { count: number; revenue: string; profit: string };
  stock_value_cost: string; stock_value_retail: string;
  low_stock_count: number; active_orders: number; writeoffs_month_cost: string;
};
type SeriesPoint = { date: string; revenue: string; profit: string; count: number };
type TopProduct = { product_id: number; name: string; quantity: string; revenue: string; profit: string };
type TopCustomer = { customer_id: number; name: string; sales_count: number; revenue: string };

export default function AnalyticsScreen() {
  const { theme } = useTheme();
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [series, setSeries] = useState<SeriesPoint[]>([]);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [topCustomers, setTopCustomers] = useState<TopCustomer[]>([]);
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const d = await apiGet<Dashboard>("/admin/inventory-analytics/dashboard");
      setDash(d.data);
      setStale(d.stale);
      setSeries((await apiGet<SeriesPoint[]>("/admin/inventory-analytics/sales-series?days=14")).data);
      setTopProducts((await apiGet<TopProduct[]>("/admin/inventory-analytics/top-products?days=30&limit=7")).data);
      setTopCustomers((await apiGet<TopCustomer[]>("/admin/inventory-analytics/top-customers?days=90&limit=7")).data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const maxRevenue = Math.max(...series.map(p => Number(p.revenue)), 1);

  return (
    <Screen refreshing={refreshing} onRefresh={load}>
      <StaleBanner visible={stale} />
      <ErrorText text={error} />

      {dash && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <Metric label="Выручка · 7 дн" value={fmtMoney(dash.sales_week.revenue)} />
          <Metric label="Прибыль · 7 дн" value={fmtMoney(dash.sales_week.profit)} accent={theme.success} />
          <Metric label="Выручка · 30 дн" value={fmtMoney(dash.sales_month.revenue)} />
          <Metric label="Прибыль · 30 дн" value={fmtMoney(dash.sales_month.profit)} accent={theme.success} />
          <Metric label="Склад (себест.)" value={fmtMoney(dash.stock_value_cost)} />
          <Metric label="Списания · 30 дн" value={fmtMoney(dash.writeoffs_month_cost)} accent={theme.warning} />
        </View>
      )}

      <Card>
        <Title>Выручка · 14 дней</Title>
        {series.length === 0 ? (
          <Empty text="Продаж за период нет" />
        ) : (
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, height: 120, marginTop: 12 }}>
            {series.map(p => (
              <View key={p.date} style={{ flex: 1, height: "100%", justifyContent: "flex-end" }}>
                <View style={{
                  height: `${Math.max(4, (Number(p.revenue) / maxRevenue) * 100)}%`,
                  backgroundColor: theme.primary, borderRadius: 3, opacity: 0.85,
                }} />
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card>
        <Title>Топ товаров · 30 дней</Title>
        {topProducts.length === 0 ? <Sub>Нет данных</Sub> : topProducts.map((p, i) => (
          <Row key={p.product_id} style={{ marginTop: 10, justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600" }}>{i + 1}. {p.name}</Text>
              <Sub>{fmtQty(p.quantity)} шт · прибыль {fmtMoney(p.profit)}</Sub>
            </View>
            <Text style={{ color: theme.text, fontWeight: "700" }}>{fmtMoney(p.revenue)}</Text>
          </Row>
        ))}
      </Card>

      <Card>
        <Title>Топ клиентов · 90 дней</Title>
        {topCustomers.length === 0 ? <Sub>Нет данных</Sub> : topCustomers.map((c, i) => (
          <Row key={c.customer_id} style={{ marginTop: 10, justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600" }}>{i + 1}. {c.name}</Text>
              <Sub>{c.sales_count} покупок</Sub>
            </View>
            <Text style={{ color: theme.text, fontWeight: "700" }}>{fmtMoney(c.revenue)}</Text>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
