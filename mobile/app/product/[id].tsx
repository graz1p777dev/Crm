import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { apiGet, apiJson } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Badge, Button, Card, ErrorText, fmtDate, fmtMoney, fmtQty, Input, Metric, Row, Screen, Sub, Title } from "@/components/ui";

type ProductDetail = {
  id: number; sku: string; barcode: string | null; name: string; description: string | null;
  unit: string; purchase_price: string; cost_price: string; retail_price: string; min_stock: string;
  total_quantity: string; reserved: string;
  stocks: { warehouse: string; quantity: string; reserved: string; available: string }[];
  movements: { id: number; movement_type: string; quantity: string; balance_after: string; created_at: string }[];
};

export default function ProductScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === "new";

  const [detail, setDetail] = useState<ProductDetail | null>(null);
  const [editing, setEditing] = useState(isNew);
  const [form, setForm] = useState({ sku: "", name: "", barcode: "", retail_price: "", purchase_price: "", min_stock: "", unit: "шт" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (isNew) return;
    setRefreshing(true);
    try {
      const r = await apiGet<ProductDetail>(`/admin/inventory/products/${id}`);
      setDetail(r.data);
      setForm({
        sku: r.data.sku, name: r.data.name, barcode: r.data.barcode ?? "",
        retail_price: String(r.data.retail_price), purchase_price: String(r.data.purchase_price),
        min_stock: String(r.data.min_stock), unit: r.data.unit,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setRefreshing(false);
    }
  }, [id, isNew]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setBusy(true);
    setError("");
    const body = {
      sku: form.sku, name: form.name, barcode: form.barcode || null, unit: form.unit || "шт",
      retail_price: Number(form.retail_price || 0), purchase_price: Number(form.purchase_price || 0),
      min_stock: Number(form.min_stock || 0),
    };
    try {
      if (isNew) {
        await apiJson("/admin/inventory/products", "POST", body);
        router.back();
      } else {
        await apiJson(`/admin/inventory/products/${id}`, "PATCH", body);
        setEditing(false);
        await load();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={load}>
      <Stack.Screen options={{ title: isNew ? "Новый товар" : detail?.name ?? "Товар" }} />
      <ErrorText text={error} />

      {editing ? (
        <Card>
          <Input label="Артикул (SKU) *" value={form.sku} onChangeText={v => setForm(f => ({ ...f, sku: v }))} autoCapitalize="none" />
          <Input label="Название *" value={form.name} onChangeText={v => setForm(f => ({ ...f, name: v }))} />
          <Input label="Штрих-код" value={form.barcode} onChangeText={v => setForm(f => ({ ...f, barcode: v }))} keyboardType="numeric" />
          <Input label="Розничная цена" value={form.retail_price} onChangeText={v => setForm(f => ({ ...f, retail_price: v }))} keyboardType="decimal-pad" />
          <Input label="Закупочная цена" value={form.purchase_price} onChangeText={v => setForm(f => ({ ...f, purchase_price: v }))} keyboardType="decimal-pad" />
          <Input label="Минимальный остаток" value={form.min_stock} onChangeText={v => setForm(f => ({ ...f, min_stock: v }))} keyboardType="decimal-pad" />
          <Input label="Ед. изм." value={form.unit} onChangeText={v => setForm(f => ({ ...f, unit: v }))} />
          <Button title="Сохранить" onPress={save} loading={busy} disabled={!form.sku || !form.name} />
          {!isNew && <Button title="Отмена" kind="secondary" onPress={() => setEditing(false)} />}
        </Card>
      ) : detail ? (
        <>
          <Sub>{detail.sku}{detail.barcode ? ` · ${detail.barcode}` : ""}</Sub>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginVertical: 12 }}>
            <Metric label="Остаток" value={`${fmtQty(detail.total_quantity)} ${detail.unit}`} />
            <Metric label="Резерв" value={fmtQty(detail.reserved)} />
            <Metric label="Себестоимость" value={fmtMoney(detail.cost_price)} />
            <Metric label="Цена" value={fmtMoney(detail.retail_price)} />
          </View>
          <Button title="Редактировать" kind="secondary" onPress={() => setEditing(true)} />

          <Card style={{ marginTop: 10 }}>
            <Title>Остатки по складам</Title>
            {detail.stocks.length === 0 ? (
              <Sub>Нет остатков</Sub>
            ) : (
              detail.stocks.map((s, i) => (
                <Row key={i} style={{ marginTop: 8, justifyContent: "space-between" }}>
                  <Text style={{ color: theme.text2, fontSize: 13 }}>{s.warehouse}</Text>
                  <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13 }}>
                    {fmtQty(s.available)} дост. / {fmtQty(s.quantity)}
                  </Text>
                </Row>
              ))
            )}
          </Card>

          <Card>
            <Title>Последние движения</Title>
            {detail.movements.length === 0 ? (
              <Sub>Движений нет</Sub>
            ) : (
              detail.movements.slice(0, 15).map(m => (
                <Row key={m.id} style={{ marginTop: 8, justifyContent: "space-between" }}>
                  <Badge status={m.movement_type} />
                  <Text style={{ color: Number(m.quantity) > 0 ? theme.success : theme.danger, fontWeight: "600", fontSize: 13 }}>
                    {Number(m.quantity) > 0 ? "+" : ""}{fmtQty(m.quantity)}
                  </Text>
                  <Text style={{ color: theme.text3, fontSize: 12 }}>{fmtDate(m.created_at)}</Text>
                </Row>
              ))
            )}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
