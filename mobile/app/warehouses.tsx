import { useCallback, useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { apiGet } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Card, Empty, ErrorText, fmtMoney, Row, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type Warehouse = { id: number; name: string; kind: string; address: string | null; stock_value: string; products_count: number };

export default function WarehousesScreen() {
  const { theme } = useTheme();
  const [items, setItems] = useState<Warehouse[]>([]);
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const r = await apiGet<Warehouse[]>("/admin/warehouses");
      setItems(r.data);
      setStale(r.stale);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <Screen scroll={false}>
      <View style={{ padding: 14, paddingBottom: 0 }}>
        <StaleBanner visible={stale} />
        <ErrorText text={error} />
      </View>
      <FlatList
        data={items}
        keyExtractor={w => String(w.id)}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        refreshing={refreshing}
        onRefresh={load}
        ListEmptyComponent={<Empty text="Складов нет" />}
        renderItem={({ item: w }) => (
          <Card>
            <Row style={{ justifyContent: "space-between" }}>
              <View>
                <Title>{w.name}</Title>
                <Sub>{w.kind === "store" ? "Торговая точка" : "Склад"}{w.address ? ` · ${w.address}` : ""}</Sub>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={{ color: theme.text, fontWeight: "700" }}>{fmtMoney(w.stock_value)}</Text>
                <Sub>{w.products_count} позиций</Sub>
              </View>
            </Row>
          </Card>
        )}
      />
    </Screen>
  );
}
