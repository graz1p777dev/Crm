import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { apiGet } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Card, Empty, ErrorText, fmtDate, Row, Screen, StaleBanner, Sub, Title } from "@/components/ui";

type Conversation = {
  id: number; amocrm_lead_id: string; chat_id: string | null; ai_enabled: boolean;
  last_message_at: string | null; client: string | null; phone: string | null;
};

export default function ChatsScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const [items, setItems] = useState<Conversation[]>([]);
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const r = await apiGet<Conversation[]>("/admin/conversations");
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
        keyExtractor={c => String(c.id)}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        refreshing={refreshing}
        onRefresh={load}
        ListEmptyComponent={<Empty text="Диалогов нет" />}
        renderItem={({ item: c }) => (
          <Card onPress={() => router.push({ pathname: "/chat/[leadId]", params: { leadId: c.amocrm_lead_id } })}>
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Title>{c.client ?? `Лид ${c.amocrm_lead_id}`}</Title>
                <Sub>{c.phone ?? "без телефона"} · {fmtDate(c.last_message_at)}</Sub>
              </View>
              <View style={{
                backgroundColor: c.ai_enabled ? theme.success + "22" : theme.bg3,
                borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "center",
              }}>
                <Text style={{ color: c.ai_enabled ? theme.success : theme.text3, fontSize: 11, fontWeight: "700" }}>
                  {c.ai_enabled ? "AI вкл" : "AI выкл"}
                </Text>
              </View>
            </Row>
          </Card>
        )}
      />
    </Screen>
  );
}
