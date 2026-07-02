import { useState } from "react";
import { KeyboardAvoidingView, Platform, Text, View } from "react-native";
import { getBaseUrl, setBaseUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { Button, ErrorText, Input } from "@/components/ui";
import { useEffect } from "react";

export default function LoginScreen() {
  const { theme } = useTheme();
  const { signIn } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [server, setServer] = useState("");
  const [showServer, setShowServer] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { getBaseUrl().then(setServer); }, []);

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      if (server) await setBaseUrl(server);
      await signIn(username.trim(), password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось войти");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: theme.bg, justifyContent: "center", padding: 24 }}
    >
      <View style={{ marginBottom: 28, alignItems: "center" }}>
        <Text style={{ color: theme.text, fontSize: 26, fontWeight: "800" }}>Demi Results</Text>
        <Text style={{ color: theme.text3, fontSize: 13, marginTop: 4 }}>Продажи · Склад · CRM · AI</Text>
      </View>

      <ErrorText text={error} />
      <Input label="Логин" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} />
      <Input label="Пароль" value={password} onChangeText={setPassword} secureTextEntry />
      <Button title={busy ? "Вход..." : "Войти"} onPress={submit} loading={busy} disabled={!username || !password} />

      <Text
        onPress={() => setShowServer(s => !s)}
        style={{ color: theme.text3, fontSize: 12, textAlign: "center", marginTop: 16, textDecorationLine: "underline" }}
      >
        {showServer ? "Скрыть адрес сервера" : "Адрес сервера"}
      </Text>
      {showServer && (
        <View style={{ marginTop: 10 }}>
          <Input label="Backend URL" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false}
            placeholder="https://your-backend.up.railway.app" />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
