import { useCallback, useEffect, useState } from "react";
import { FlatList, View } from "react-native";
import { apiGet, apiJson } from "@/lib/api";
import { Badge, Button, Card, Empty, ErrorText, fmtDate, Row, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type Notification = {
  id: number; kind: string; title: string; body: string | null; is_read: boolean; created_at: string;
};

export default function NotificationsScreen() {
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const r = await apiGet<{ items: Notification[]; unread: number }>("/admin/notifications?per_page=100");
      setItems(r.data.items);
      setUnread(r.data.unread);
      setStale(r.stale);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const markAll = async () => {
    setBusy(true);
    try {
      await apiJson("/admin/notifications/read-all", "POST");
      await load();
    } finally {
      setBusy(false);
    }
  };

  const markOne = async (n: Notification) => {
    if (n.is_read) return;
    try {
      await apiJson(`/admin/notifications/${n.id}/read`, "POST");
      await load();
    } catch { /* игнорируем */ }
  };

  return (
    <Screen scroll={false}>
      <View style={{ padding: 14, paddingBottom: 0 }}>
        <StaleBanner visible={stale} />
        <ErrorText text={error} />
        {unread > 0 && <Button title={`Прочитать все (${unread})`} kind="secondary" onPress={markAll} disabled={busy} />}
      </View>
      <FlatList
        data={items}
        keyExtractor={n => String(n.id)}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        refreshing={refreshing}
        onRefresh={load}
        ListEmptyComponent={<Empty text="Уведомлений нет" />}
        renderItem={({ item: n }) => (
          <Card onPress={() => markOne(n)} style={{ opacity: n.is_read ? 0.6 : 1 }}>
            <Row style={{ justifyContent: "space-between", marginBottom: 4 }}>
              <Badge status={n.kind} />
              <Sub>{fmtDate(n.created_at)}</Sub>
            </Row>
            <Title>{n.title}</Title>
            {n.body && <Sub>{n.body}</Sub>}
          </Card>
        )}
      />
    </Screen>
  );
}
