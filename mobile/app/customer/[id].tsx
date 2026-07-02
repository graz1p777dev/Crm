import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { apiGet } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Badge, Card, ErrorText, fmtDate, fmtMoney, Metric, Row, Screen, Sub, Title } from "@/components/ui";

type CustomerDetail = {
  id: number; name: string; phone: string | null; email: string | null; address: string | null;
  notes: string | null; discount_percent: string; total_purchases: string;
  orders: { id: number; number: string; status: string; total_amount: string; created_at: string }[];
  sales: { id: number; number: string; total_amount: string; profit: string; created_at: string }[];
};

export default function CustomerScreen() {
  const { theme } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const r = await apiGet<CustomerDetail>(`/admin/customers/${id}`);
      setDetail(r.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setRefreshing(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  return (
    <Screen refreshing={refreshing} onRefresh={load}>
      <Stack.Screen options={{ title: detail?.name ?? "Клиент" }} />
      <ErrorText text={error} />
      {detail && (
        <>
          <Sub>{[detail.phone, detail.email, detail.address].filter(Boolean).join(" · ") || "без контактов"}</Sub>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginVertical: 12 }}>
            <Metric label="Всего покупок" value={fmtMoney(detail.total_purchases)} />
            <Metric label="Скидка" value={`${Number(detail.discount_percent)}%`} />
          </View>
          {detail.notes && (
            <Card><Sub>{detail.notes}</Sub></Card>
          )}

          <Card>
            <Title>Заказы</Title>
            {detail.orders.length === 0 ? <Sub>Заказов нет</Sub> : detail.orders.map(o => (
              <Row key={o.id} style={{ marginTop: 8, justifyContent: "space-between" }}>
                <View>
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600" }}>{o.number}</Text>
                  <Sub>{fmtDate(o.created_at)}</Sub>
                </View>
                <View style={{ alignItems: "flex-end", gap: 3 }}>
                  <Text style={{ color: theme.text, fontWeight: "600" }}>{fmtMoney(o.total_amount)}</Text>
                  <Badge status={o.status} />
                </View>
              </Row>
            ))}
          </Card>

          <Card>
            <Title>Продажи</Title>
            {detail.sales.length === 0 ? <Sub>Продаж нет</Sub> : detail.sales.map(s => (
              <Row key={s.id} style={{ marginTop: 8, justifyContent: "space-between" }}>
                <View>
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600" }}>{s.number}</Text>
                  <Sub>{fmtDate(s.created_at)}</Sub>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ color: theme.text, fontWeight: "600" }}>{fmtMoney(s.total_amount)}</Text>
                  <Text style={{ color: theme.success, fontSize: 12 }}>+{fmtMoney(s.profit)}</Text>
                </View>
              </Row>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
