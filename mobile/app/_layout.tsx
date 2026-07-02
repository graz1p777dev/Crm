import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AuthProvider, useAuth } from "@/lib/auth";
import { ThemeProvider, useTheme } from "@/lib/theme";

function RootNavigator() {
  const { theme } = useTheme();
  const { ready, authenticated } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const onLogin = segments[0] === "login";
    if (!authenticated && !onLogin) router.replace("/login");
    if (authenticated && onLogin) router.replace("/");
  }, [ready, authenticated, segments, router]);

  return (
    <>
      <StatusBar style={theme.dark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.bg2 },
          headerTintColor: theme.text,
          headerTitleStyle: { fontWeight: "700" },
          contentStyle: { backgroundColor: theme.bg },
        }}
      >
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="product/[id]" options={{ title: "Товар" }} />
        <Stack.Screen name="chat/[leadId]" options={{ title: "Чат" }} />
        <Stack.Screen name="customer/[id]" options={{ title: "Клиент" }} />
        <Stack.Screen name="stock" options={{ title: "Остатки" }} />
        <Stack.Screen name="customers" options={{ title: "Клиенты" }} />
        <Stack.Screen name="suppliers" options={{ title: "Поставщики" }} />
        <Stack.Screen name="purchases" options={{ title: "Закупки" }} />
        <Stack.Screen name="warehouses" options={{ title: "Склады" }} />
        <Stack.Screen name="analytics" options={{ title: "Аналитика" }} />
        <Stack.Screen name="notifications" options={{ title: "Уведомления" }} />
        <Stack.Screen name="settings" options={{ title: "Настройки" }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </ThemeProvider>
  );
}
