import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { getBaseUrl, setBaseUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { Button, Card, Input, Row, Screen, Sub, Title } from "@/components/ui";

export default function SettingsScreen() {
  const { theme, mode, setMode } = useTheme();
  const { signOut, username } = useAuth();
  const [server, setServer] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => { getBaseUrl().then(setServer); }, []);

  const saveServer = async () => {
    await setBaseUrl(server);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <Screen>
      <Card>
        <Title>Профиль</Title>
        <Sub>{username ? `Пользователь: ${username}` : "Авторизованная сессия"}</Sub>
        <View style={{ height: 8 }} />
        <Button title="Выйти из аккаунта" kind="danger" onPress={signOut} />
      </Card>

      <Card>
        <Title>Тема оформления</Title>
        <View style={{ height: 8 }} />
        <Row>
          {([["system", "Системная"], ["light", "Светлая"], ["dark", "Тёмная"]] as const).map(([value, label]) => (
            <Text
              key={value}
              onPress={() => setMode(value)}
              style={{
                flex: 1, textAlign: "center", paddingVertical: 10, borderRadius: 10, overflow: "hidden",
                backgroundColor: mode === value ? theme.primary : theme.bg3,
                color: mode === value ? "#fff" : theme.text2, fontWeight: "600", fontSize: 13,
              }}
            >
              {label}
            </Text>
          ))}
        </Row>
      </Card>

      <Card>
        <Title>Сервер</Title>
        <Sub>Backend API — тот же, что и у веб-версии</Sub>
        <View style={{ height: 8 }} />
        <Input value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false}
          placeholder="https://your-backend.up.railway.app" />
        <Button title={saved ? "Сохранено ✓" : "Сохранить адрес"} kind="secondary" onPress={saveServer} />
      </Card>

      <Card>
        <Title>О приложении</Title>
        <Sub>Demi Results Mobile 1.0 · продажи, склад, CRM и AI-ассистент в одном приложении.
          Офлайн-режим: последние загруженные данные доступны без интернета.</Sub>
      </Card>
    </Screen>
  );
}
