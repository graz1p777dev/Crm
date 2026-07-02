import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { apiGet } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Badge, Card, Empty, ErrorText, fmtMoney, fmtQty, Metric, Row, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type Dashboard = {
  sales_today: { count: number; revenue: string; profit: string };
  sales_month: { count: number; revenue: string; profit: string };
  stock_value_cost: string;
  low_stock_count: number;
  active_orders: number;
  customers_total: number;
  products_total: number;
};
type TopProduct = { product_id: number; name: string; quantity: string; revenue: string };
type Notification = { id: number; kind: string; title: string; created_at: string };

export default function DashboardScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [top, setTop] = useState<TopProduct[]>([]);
  const [alerts, setAlerts] = useState<Notification[]>([]);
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
      const t = await apiGet<TopProduct[]>("/admin/inventory-analytics/top-products?days=30&limit=5");
      setTop(t.data);
      const n = await apiGet<{ items: Notification[] }>("/admin/notifications?unread_only=true&per_page=5");
      setAlerts(n.data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <Screen refreshing={refreshing} onRefresh={load}>
      <StaleBanner visible={stale} />
      <ErrorText text={error} />

      {dash && (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
            <Metric label="Выручка сегодня" value={fmtMoney(dash.sales_today.revenue)} />
            <Metric label="Прибыль сегодня" value={fmtMoney(dash.sales_today.profit)} accent={theme.success} />
            <Metric label="Выручка · 30 дн" value={fmtMoney(dash.sales_month.revenue)} />
            <Metric label="Прибыль · 30 дн" value={fmtMoney(dash.sales_month.profit)} accent={theme.success} />
            <Metric label="Остатки (себест.)" value={fmtMoney(dash.stock_value_cost)} />
            <Metric label="Активные заказы" value={String(dash.active_orders)} />
            <Metric label="Ниже минимума" value={String(dash.low_stock_count)}
              accent={dash.low_stock_count ? theme.danger : undefined} />
            <Metric label="Товары" value={String(dash.products_total)} />
          </View>
        </>
      )}

      <Card>
        <Title>Топ товаров · 30 дней</Title>
        {top.length === 0 ? (
          <Empty text="Продаж пока нет" />
        ) : (
          top.map((p, i) => (
            <Row key={p.product_id} style={{ marginTop: 10, justifyContent: "space-between" }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600" }}>{i + 1}. {p.name}</Text>
                <Sub>{fmtQty(p.quantity)} шт</Sub>
              </View>
              <Text style={{ color: theme.text, fontWeight: "700" }}>{fmtMoney(p.revenue)}</Text>
            </Row>
          ))
        )}
      </Card>

      <Card onPress={() => router.push("/notifications")}>
        <Title>Уведомления</Title>
        {alerts.length === 0 ? (
          <Sub>Непрочитанных нет</Sub>
        ) : (
          alerts.map(a => (
            <Row key={a.id} style={{ marginTop: 10 }}>
              <Badge status={a.kind} />
              <Text style={{ color: theme.text2, fontSize: 13, flex: 1 }} numberOfLines={1}>{a.title}</Text>
            </Row>
          ))
        )}
      </Card>
    </Screen>
  );
}
