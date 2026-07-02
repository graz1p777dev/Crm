import { useCallback, useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { apiGet } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Card, Empty, ErrorText, fmtMoney, fmtQty, Input, Row, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type StockRow = {
  id: number; product: string; sku: string; unit: string; warehouse: string;
  quantity: string; reserved: string; available: string; min_stock: string; value: string;
};

export default function StockScreen() {
  const { theme } = useTheme();
  const [items, setItems] = useState<StockRow[]>([]);
  const [search, setSearch] = useState("");
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const params = new URLSearchParams({ per_page: "200" });
      if (search) params.set("search", search);
      const r = await apiGet<{ items: StockRow[] }>(`/admin/stock?${params}`);
      setItems(r.data.items);
      setStale(r.stale);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setRefreshing(false);
    }
  }, [search]);

  useEffect(() => { load(); }, [load]);

  return (
    <Screen scroll={false}>
      <View style={{ padding: 14, paddingBottom: 0 }}>
        <StaleBanner visible={stale} />
        <ErrorText text={error} />
        <Input placeholder="Поиск товара" value={search} onChangeText={setSearch} />
      </View>
      <FlatList
        data={items}
        keyExtractor={s => String(s.id)}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        refreshing={refreshing}
        onRefresh={load}
        ListEmptyComponent={<Empty text="Остатков нет" />}
        renderItem={({ item: s }) => {
          const low = Number(s.min_stock) > 0 && Number(s.available) <= Number(s.min_stock);
          return (
            <Card>
              <Row style={{ justifyContent: "space-between" }}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Title>{s.product}</Title>
                  <Sub>{s.sku} · {s.warehouse}</Sub>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ color: low ? theme.danger : theme.text, fontWeight: "700" }}>
                    {fmtQty(s.available)} {s.unit}
                  </Text>
                  <Sub>{fmtMoney(s.value)}</Sub>
                </View>
              </Row>
            </Card>
          );
        }}
      />
    </Screen>
  );
}
