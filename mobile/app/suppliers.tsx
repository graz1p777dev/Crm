import { useCallback, useEffect, useState } from "react";
import { FlatList, View } from "react-native";
import { apiGet } from "@/lib/api";
import { Card, Empty, ErrorText, Input, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type Supplier = { id: number; name: string; contact_person: string | null; phone: string | null; payment_terms: string | null };

export default function SuppliersScreen() {
  const [items, setItems] = useState<Supplier[]>([]);
  const [search, setSearch] = useState("");
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const params = search ? `?search=${encodeURIComponent(search)}` : "";
      const r = await apiGet<Supplier[]>(`/admin/suppliers${params}`);
      setItems(r.data);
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
        <Input placeholder="Поиск поставщика" value={search} onChangeText={setSearch} />
      </View>
      <FlatList
        data={items}
        keyExtractor={s => String(s.id)}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        refreshing={refreshing}
        onRefresh={load}
        ListEmptyComponent={<Empty text="Поставщиков нет" />}
        renderItem={({ item: s }) => (
          <Card>
            <Title>{s.name}</Title>
            <Sub>{[s.contact_person, s.phone, s.payment_terms].filter(Boolean).join(" · ") || "без деталей"}</Sub>
          </Card>
        )}
      />
    </Screen>
  );
}
