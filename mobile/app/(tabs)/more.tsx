import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { Button, Card, Row, Screen, Sub, Title } from "@/components/ui";

const SECTIONS: { title: string; items: { icon: keyof typeof Ionicons.glyphMap; label: string; href: string }[] }[] = [
  {
    title: "Склад",
    items: [
      { icon: "layers-outline", label: "Остатки", href: "/stock" },
      { icon: "business-outline", label: "Склады", href: "/warehouses" },
      { icon: "download-outline", label: "Закупки", href: "/purchases" },
    ],
  },
  {
    title: "Продажи",
    items: [
      { icon: "people-outline", label: "Клиенты", href: "/customers" },
      { icon: "cube-outline", label: "Поставщики", href: "/suppliers" },
      { icon: "stats-chart-outline", label: "Аналитика", href: "/analytics" },
    ],
  },
  {
    title: "Система",
    items: [
      { icon: "notifications-outline", label: "Уведомления", href: "/notifications" },
      { icon: "settings-outline", label: "Настройки и профиль", href: "/settings" },
    ],
  },
];

export default function MoreScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { signOut, username } = useAuth();

  return (
    <Screen>
      {SECTIONS.map(section => (
        <View key={section.title} style={{ marginBottom: 8 }}>
          <Sub>{section.title.toUpperCase()}</Sub>
          <View style={{ height: 6 }} />
          {section.items.map(item => (
            <Card key={item.href} onPress={() => router.push(item.href as never)} style={{ paddingVertical: 12 }}>
              <Row>
                <Ionicons name={item.icon} size={18} color={theme.primary} />
                <Title>{item.label}</Title>
                <View style={{ flex: 1 }} />
                <Ionicons name="chevron-forward" size={16} color={theme.text3} />
              </Row>
            </Card>
          ))}
        </View>
      ))}

      <Card>
        <Text style={{ color: theme.text3, fontSize: 12, marginBottom: 8 }}>
          {username ? `Вы вошли как ${username}` : "Авторизованная сессия"}
        </Text>
        <Button title="Выйти" kind="danger" onPress={signOut} />
      </Card>
    </Screen>
  );
}
