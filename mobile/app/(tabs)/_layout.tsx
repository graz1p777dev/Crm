import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { useTheme } from "@/lib/theme";

export default function TabsLayout() {
  const { theme } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: theme.bg2 },
        headerTintColor: theme.text,
        headerTitleStyle: { fontWeight: "700" },
        tabBarStyle: { backgroundColor: theme.bg2, borderTopColor: theme.border },
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.text3,
      }}
    >
      <Tabs.Screen name="index" options={{
        title: "Главная",
        tabBarIcon: ({ color, size }) => <Ionicons name="grid-outline" size={size} color={color} />,
      }} />
      <Tabs.Screen name="products" options={{
        title: "Товары",
        tabBarIcon: ({ color, size }) => <Ionicons name="cube-outline" size={size} color={color} />,
      }} />
      <Tabs.Screen name="orders" options={{
        title: "Заказы",
        tabBarIcon: ({ color, size }) => <Ionicons name="cart-outline" size={size} color={color} />,
      }} />
      <Tabs.Screen name="chats" options={{
        title: "CRM",
        tabBarIcon: ({ color, size }) => <Ionicons name="chatbubbles-outline" size={size} color={color} />,
      }} />
      <Tabs.Screen name="more" options={{
        title: "Ещё",
        tabBarIcon: ({ color, size }) => <Ionicons name="menu-outline" size={size} color={color} />,
      }} />
    </Tabs>
  );
}
