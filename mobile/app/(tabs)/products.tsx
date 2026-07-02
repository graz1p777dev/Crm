import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { apiGet } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Button, Card, Empty, ErrorText, fmtMoney, fmtQty, Input, Row, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type Product = {
  id: number; sku: string; name: string; unit: string; category: string | null;
  retail_price: string; cost_price: string; total_quantity: string; reserved: string; min_stock: string;
};

export default function ProductsScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const [items, setItems] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const params = new URLSearchParams({ per_page: "100" });
      if (search) params.set("search", search);
      const r = await apiGet<{ items: Product[] }>(`/admin/inventory/products?${params}`);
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
        <Input placeholder="Поиск: название, артикул, штрих-код" value={search} onChangeText={setSearch} />
        <Button title="+ Новый товар" onPress={() => router.push("/product/new")} />
      </View>
      <FlatList
        data={items}
        keyExtractor={p => String(p.id)}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        refreshing={refreshing}
        onRefresh={load}
        ListEmptyComponent={<Empty text="Товары не найдены" />}
        renderItem={({ item: p }) => {
          const available = Number(p.total_quantity) - Number(p.reserved);
          const low = Number(p.min_stock) > 0 && available <= Number(p.min_stock);
          return (
            <Card onPress={() => router.push({ pathname: "/product/[id]", params: { id: String(p.id) } })}>
              <Row style={{ justifyContent: "space-between" }}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Title>{p.name}</Title>
                  <Sub>{p.sku}{p.category ? ` · ${p.category}` : ""}</Sub>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{fmtMoney(p.retail_price)}</Text>
                  <Text style={{ color: low ? theme.danger : theme.text3, fontSize: 12, fontWeight: low ? "700" : "400" }}>
                    {fmtQty(p.total_quantity)} {p.unit}
                  </Text>
                </View>
              </Row>
            </Card>
          );
        }}
      />
    </Screen>
  );
}
