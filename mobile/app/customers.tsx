import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, View } from "react-native";
import { apiGet, apiJson } from "@/lib/api";
import { Button, Card, Empty, ErrorText, Input, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type Customer = { id: number; name: string; phone: string | null; email: string | null };

export default function CustomersScreen() {
  const router = useRouter();
  const [items, setItems] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const params = new URLSearchParams({ per_page: "100" });
      if (search) params.set("search", search);
      const r = await apiGet<{ items: Customer[] }>(`/admin/customers?${params}`);
      setItems(r.data.items);
      setStale(r.stale);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setRefreshing(false);
    }
  }, [search]);

  useEffect(() => { load(); }, [load]);

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      await apiJson("/admin/customers", "POST", { name: form.name, phone: form.phone || null });
      setCreating(false);
      setForm({ name: "", phone: "" });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось создать клиента");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll={false}>
      <View style={{ padding: 14, paddingBottom: 0 }}>
        <StaleBanner visible={stale} />
        <ErrorText text={error} />
        <Input placeholder="Имя, телефон, email" value={search} onChangeText={setSearch} />
        {creating ? (
          <Card>
            <Input label="Имя *" value={form.name} onChangeText={v => setForm(f => ({ ...f, name: v }))} />
            <Input label="Телефон" value={form.phone} onChangeText={v => setForm(f => ({ ...f, phone: v }))} keyboardType="phone-pad" />
            <Button title="Создать" onPress={create} loading={busy} disabled={!form.name} />
            <Button title="Отмена" kind="secondary" onPress={() => setCreating(false)} />
          </Card>
        ) : (
          <Button title="+ Новый клиент" onPress={() => setCreating(true)} />
        )}
      </View>
      <FlatList
        data={items}
        keyExtractor={c => String(c.id)}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        refreshing={refreshing}
        onRefresh={load}
        ListEmptyComponent={<Empty text="Клиентов нет" />}
        renderItem={({ item: c }) => (
          <Card onPress={() => router.push({ pathname: "/customer/[id]", params: { id: String(c.id) } })}>
            <Title>{c.name}</Title>
            <Sub>{[c.phone, c.email].filter(Boolean).join(" · ") || "без контактов"}</Sub>
          </Card>
        )}
      />
    </Screen>
  );
}
