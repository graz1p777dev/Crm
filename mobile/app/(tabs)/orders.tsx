import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { apiGet, apiJson } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Badge, Button, Card, Empty, ErrorText, fmtDate, fmtMoney, Row, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type Order = {
  id: number; number: string; customer: string | null; status: string;
  payment_status: string; total_amount: string; created_at: string;
};
type Sale = {
  id: number; number: string; customer: string | null; total_amount: string; profit: string; created_at: string; status: string;
};

const ORDER_ACTIONS: Record<string, { status: string; label: string }[]> = {
  new: [{ status: "confirmed", label: "Подтвердить" }, { status: "cancelled", label: "Отменить" }],
  confirmed: [{ status: "shipped", label: "Отгрузить" }, { status: "paid", label: "Оплачен" }, { status: "cancelled", label: "Отменить" }],
  paid: [{ status: "shipped", label: "Отгрузить" }, { status: "cancelled", label: "Отменить" }],
  shipped: [{ status: "completed", label: "Завершить" }],
};

export default function OrdersScreen() {
  const { theme } = useTheme();
  const [tab, setTab] = useState<"orders" | "sales">("orders");
  const [orders, setOrders] = useState<Order[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      if (tab === "orders") {
        const r = await apiGet<{ items: Order[] }>("/admin/orders?per_page=100");
        setOrders(r.data.items);
        setStale(r.stale);
      } else {
        const r = await apiGet<{ items: Sale[] }>("/admin/sales?per_page=100");
        setSales(r.data.items);
        setStale(r.stale);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setRefreshing(false);
    }
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  const changeStatus = async (order: Order, status: string) => {
    setBusy(true);
    setError("");
    try {
      await apiJson(`/admin/orders/${order.id}/status?status=${status}`, "POST");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось изменить статус");
    } finally {
      setBusy(false);
    }
  };

  const TabButton = ({ id, label }: { id: "orders" | "sales"; label: string }) => (
    <Pressable onPress={() => setTab(id)} style={{
      flex: 1, paddingVertical: 10, alignItems: "center",
      borderBottomWidth: 2, borderBottomColor: tab === id ? theme.primary : "transparent",
    }}>
      <Text style={{ color: tab === id ? theme.primary : theme.text3, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen scroll={false}>
      <Row style={{ backgroundColor: theme.bg2, borderBottomWidth: 1, borderBottomColor: theme.border, gap: 0 }}>
        <TabButton id="orders" label="Заказы" />
        <TabButton id="sales" label="Продажи" />
      </Row>
      <View style={{ padding: 14, paddingBottom: 0 }}>
        <StaleBanner visible={stale} />
        <ErrorText text={error} />
      </View>

      {tab === "orders" ? (
        <FlatList
          data={orders}
          keyExtractor={o => String(o.id)}
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          refreshing={refreshing}
          onRefresh={load}
          ListEmptyComponent={<Empty text="Заказов нет" />}
          renderItem={({ item: o }) => (
            <Card onPress={() => setExpanded(expanded === o.id ? null : o.id)}>
              <Row style={{ justifyContent: "space-between" }}>
                <View>
                  <Title>{o.number}</Title>
                  <Sub>{o.customer ?? "Без клиента"} · {fmtDate(o.created_at)}</Sub>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Text style={{ color: theme.text, fontWeight: "700" }}>{fmtMoney(o.total_amount)}</Text>
                  <Badge status={o.status} />
                </View>
              </Row>
              {expanded === o.id && (
                <View style={{ marginTop: 12 }}>
                  {(ORDER_ACTIONS[o.status] ?? []).map(a => (
                    <Button key={a.status} title={a.label} kind={a.status === "cancelled" ? "danger" : "primary"}
                      onPress={() => changeStatus(o, a.status)} disabled={busy} />
                  ))}
                  {!(ORDER_ACTIONS[o.status] ?? []).length && <Sub>Заказ закрыт</Sub>}
                </View>
              )}
            </Card>
          )}
        />
      ) : (
        <FlatList
          data={sales}
          keyExtractor={s => String(s.id)}
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          refreshing={refreshing}
          onRefresh={load}
          ListEmptyComponent={<Empty text="Продаж нет" />}
          renderItem={({ item: s }) => (
            <Card>
              <Row style={{ justifyContent: "space-between" }}>
                <View>
                  <Title>{s.number}</Title>
                  <Sub>{s.customer ?? "Без клиента"} · {fmtDate(s.created_at)}</Sub>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ color: theme.text, fontWeight: "700" }}>{fmtMoney(s.total_amount)}</Text>
                  <Text style={{ color: Number(s.profit) >= 0 ? theme.success : theme.danger, fontSize: 12, fontWeight: "600" }}>
                    +{fmtMoney(s.profit)}
                  </Text>
                </View>
              </Row>
            </Card>
          )}
        />
      )}
    </Screen>
  );
}
