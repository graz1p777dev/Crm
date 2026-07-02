import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { apiGet, apiJson } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { ErrorText, fmtDate, Screen } from "@/components/ui";

type ChatMessage = { id: number; role: string; text: string; status: string; created_at: string | null };
type Chat = { lead_id: string; client_name: string | null; client_phone: string | null; messages: ChatMessage[] };
type Conversation = { id: number; amocrm_lead_id: string; ai_enabled: boolean };

export default function ChatScreen() {
  const { theme } = useTheme();
  const { leadId } = useLocalSearchParams<{ leadId: string }>();
  const [chat, setChat] = useState<Chat | null>(null);
  const [dbLeadId, setDbLeadId] = useState<number | null>(null);
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiGet<Chat>(`/admin/chat/${leadId}`);
      setChat(r.data);
      const convs = await apiGet<Conversation[]>("/admin/conversations");
      const conv = convs.data.find(c => c.amocrm_lead_id === String(leadId));
      if (conv) {
        setDbLeadId(conv.id);
        setAiEnabled(conv.ai_enabled);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки чата");
    }
  }, [leadId]);

  useEffect(() => { load(); }, [load]);

  const send = async () => {
    if (!text.trim() || !dbLeadId) return;
    setBusy(true);
    setError("");
    try {
      await apiJson(`/admin/leads/${dbLeadId}/messages`, "POST", { text: text.trim() });
      setText("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось отправить");
    } finally {
      setBusy(false);
    }
  };

  const toggleAI = async () => {
    if (dbLeadId === null || aiEnabled === null) return;
    try {
      await apiJson(`/admin/leads/${dbLeadId}/ai`, "PATCH", { enabled: !aiEnabled });
      setAiEnabled(!aiEnabled);
    } catch {
      setError("Не удалось переключить AI");
    }
  };

  return (
    <Screen scroll={false}>
      <Stack.Screen options={{
        title: chat?.client_name ?? `Лид ${leadId}`,
        headerRight: () => (
          <Pressable onPress={toggleAI} style={{ paddingHorizontal: 8 }}>
            <Text style={{ color: aiEnabled ? theme.success : theme.text3, fontWeight: "700", fontSize: 12 }}>
              {aiEnabled === null ? "" : aiEnabled ? "AI вкл" : "AI выкл"}
            </Text>
          </Pressable>
        ),
      }} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }} keyboardVerticalOffset={90}>
        <View style={{ padding: 10, paddingBottom: 0 }}>
          <ErrorText text={error} />
        </View>
        <FlatList
          ref={listRef}
          data={chat?.messages ?? []}
          keyExtractor={m => String(m.id)}
          contentContainerStyle={{ padding: 12, paddingBottom: 16 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          renderItem={({ item: m }) => {
            const mine = m.role !== "user";
            return (
              <View style={{
                alignSelf: mine ? "flex-end" : "flex-start",
                backgroundColor: mine ? theme.primary : theme.bg2,
                borderColor: theme.border, borderWidth: mine ? 0 : 1,
                borderRadius: 14, padding: 10, marginBottom: 8, maxWidth: "82%",
              }}>
                <Text style={{ color: mine ? "#fff" : theme.text, fontSize: 14 }}>{m.text}</Text>
                <Text style={{ color: mine ? "#ffffffaa" : theme.text3, fontSize: 10, marginTop: 4, textAlign: "right" }}>
                  {fmtDate(m.created_at)}
                </Text>
              </View>
            );
          }}
        />
        <View style={{
          flexDirection: "row", alignItems: "center", gap: 8, padding: 10,
          borderTopWidth: 1, borderTopColor: theme.border, backgroundColor: theme.bg2,
        }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Сообщение клиенту..."
            placeholderTextColor={theme.text3}
            multiline
            style={{
              flex: 1, backgroundColor: theme.bg3, borderRadius: 12, color: theme.text,
              paddingHorizontal: 12, paddingVertical: 8, maxHeight: 100, fontSize: 14,
            }}
          />
          <Pressable onPress={send} disabled={busy || !text.trim() || !dbLeadId}
            style={{ backgroundColor: theme.primary, borderRadius: 999, padding: 10, opacity: busy || !text.trim() ? 0.5 : 1 }}>
            <Ionicons name="send" size={16} color="#fff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
