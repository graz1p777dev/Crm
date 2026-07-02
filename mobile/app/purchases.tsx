import { useCallback, useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { apiGet, apiJson } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Badge, Button, Card, Empty, ErrorText, fmtDate, fmtMoney, Row, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type Purchase = {
  id: number; number: string; supplier: string; warehouse: string; status: string;
  total_amount: string; created_at: string;
};

export default function PurchasesScreen() {
  const { theme } = useTheme();
  const [items, setItems] = useState<Purchase[]>([]);
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const r = await apiGet<{ items: Purchase[] }>("/admin/purchases?per_page=100");
      setItems(r.data.items);
      setStale(r.stale);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const act = async (p: Purchase, verb: "order" | "receive" | "cancel") => {
    setBusy(true);
    setError("");
    try {
      await apiJson(`/admin/purchases/${p.id}/${verb}`, "POST", verb === "receive" ? {} : undefined);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Операция не выполнена");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll={false}>
      <View style={{ padding: 14, paddingBottom: 0 }}>
        <StaleBanner visible={stale} />
        <ErrorText text={error} />
        <Sub>Создание закупок доступно в веб-версии. Здесь: просмотр и приемка.</Sub>
        <View style={{ height: 8 }} />
      </View>
      <FlatList
        data={items}
        keyExtractor={p => String(p.id)}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        refreshing={refreshing}
        onRefresh={load}
        ListEmptyComponent={<Empty text="Закупок нет" />}
        renderItem={({ item: p }) => (
          <Card onPress={() => setExpanded(expanded === p.id ? null : p.id)}>
            <Row style={{ justifyContent: "space-between" }}>
              <View>
                <Title>{p.number}</Title>
                <Sub>{p.supplier} → {p.warehouse} · {fmtDate(p.created_at)}</Sub>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Text style={{ color: theme.text, fontWeight: "700" }}>{fmtMoney(p.total_amount)}</Text>
                <Badge status={p.status} />
              </View>
            </Row>
            {expanded === p.id && (p.status === "draft" || p.status === "ordered") && (
              <View style={{ marginTop: 12 }}>
                {p.status === "draft" && <Button title="Отправить поставщику" kind="secondary" onPress={() => act(p, "order")} disabled={busy} />}
                <Button title="Принять на склад" onPress={() => act(p, "receive")} disabled={busy} />
                <Button title="Отменить" kind="danger" onPress={() => act(p, "cancel")} disabled={busy} />
              </View>
            )}
          </Card>
        )}
      />
    </Screen>
  );
}
