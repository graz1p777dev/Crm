import React, { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleProp,
  Text,
  TextInput,
  View,
  ViewStyle,
} from "react-native";
import { useTheme } from "@/lib/theme";

export function fmtMoney(v: unknown): string {
  const n = Number(v ?? 0);
  return n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
}

export function fmtQty(v: unknown): string {
  const n = Number(v ?? 0);
  return n.toLocaleString("ru-RU", { maximumFractionDigits: 3 });
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" }) +
    " " + d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

export const STATUS_LABELS: Record<string, string> = {
  draft: "Черновик", ordered: "Заказано", received: "Принято", cancelled: "Отменено",
  new: "Новый", confirmed: "Подтвержден", paid: "Оплачен", shipped: "Отгружен",
  completed: "Завершен", refunded: "Возврат", in_progress: "В работе",
  unpaid: "Не оплачен", partial: "Частично",
  low_stock: "Остаток", expiry: "Срок", order: "Заказ", system: "Система",
  receipt: "Приход", sale: "Продажа", writeoff: "Списание",
  return_in: "Возврат+", return_out: "Возврат−", transfer_in: "Перемещ.+", transfer_out: "Перемещ.−",
  adjustment: "Корректировка",
};

export function Badge({ status }: { status: string }) {
  const { theme } = useTheme();
  const colors: Record<string, string> = {
    draft: theme.text3, ordered: theme.primary, received: theme.success, cancelled: theme.danger,
    new: theme.primary, confirmed: "#7C3AED", paid: theme.success, shipped: theme.warning,
    completed: theme.success, refunded: theme.danger, in_progress: theme.warning,
    unpaid: theme.danger, partial: theme.warning,
    low_stock: theme.danger, expiry: theme.warning, order: theme.primary, system: theme.text3,
    receipt: theme.success, sale: theme.primary, writeoff: theme.danger,
    return_in: "#7C3AED", return_out: theme.warning, transfer_in: theme.success, transfer_out: theme.warning,
    adjustment: theme.text3,
  };
  const color = colors[status] ?? theme.text3;
  return (
    <View style={{ backgroundColor: color + "1F", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, alignSelf: "flex-start" }}>
      <Text style={{ color, fontSize: 11, fontWeight: "600" }}>{STATUS_LABELS[status] ?? status}</Text>
    </View>
  );
}

export function Screen({ children, refreshing, onRefresh, scroll = true, style }: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  if (!scroll) {
    return <View style={[{ flex: 1, backgroundColor: theme.bg }, style]}>{children}</View>;
  }
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={[{ padding: 14, paddingBottom: 40 }, style]}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={theme.text3} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const { theme } = useTheme();
  const base: ViewStyle = {
    backgroundColor: theme.bg2, borderColor: theme.border, borderWidth: 1,
    borderRadius: 14, padding: 14, marginBottom: 10,
  };
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [base, { opacity: pressed ? 0.7 : 1 }, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

export function Title({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  return <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700" }}>{children}</Text>;
}

export function Sub({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  return <Text style={{ color: theme.text3, fontSize: 12, marginTop: 2 }}>{children}</Text>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap: 8 }, style]}>{children}</View>;
}

export function Metric({ label, value, accent }: { label: string; value: string; accent?: string }) {
  const { theme } = useTheme();
  return (
    <View style={{
      backgroundColor: theme.bg2, borderColor: theme.border, borderWidth: 1,
      borderRadius: 14, padding: 14, flexGrow: 1, flexBasis: "45%",
    }}>
      <Text style={{ color: theme.text3, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</Text>
      <Text style={{ color: accent ?? theme.text, fontSize: 20, fontWeight: "700", marginTop: 4 }}>{value}</Text>
    </View>
  );
}

export function Input(props: React.ComponentProps<typeof TextInput> & { label?: string }) {
  const { theme } = useTheme();
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginBottom: 10 }}>
      {label && <Text style={{ color: theme.text3, fontSize: 11, fontWeight: "600", marginBottom: 4 }}>{label}</Text>}
      <TextInput
        placeholderTextColor={theme.text3}
        style={[{
          backgroundColor: theme.bg3, borderColor: theme.border, borderWidth: 1, borderRadius: 10,
          color: theme.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14,
        }, style]}
        {...rest}
      />
    </View>
  );
}

export function Button({ title, onPress, kind = "primary", disabled, loading }: {
  title: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  loading?: boolean;
}) {
  const { theme } = useTheme();
  const bg = kind === "primary" ? theme.primary : kind === "danger" ? theme.danger : theme.bg3;
  const color = kind === "secondary" ? theme.text : "#fff";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => ({
        backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        borderRadius: 10, paddingVertical: 12, alignItems: "center", marginVertical: 4,
        borderWidth: kind === "secondary" ? 1 : 0, borderColor: theme.border,
      })}
    >
      {loading ? <ActivityIndicator color={color} /> : <Text style={{ color, fontWeight: "700", fontSize: 14 }}>{title}</Text>}
    </Pressable>
  );
}

export function Empty({ text }: { text: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ padding: 32, alignItems: "center" }}>
      <Text style={{ color: theme.text3, fontSize: 13, textAlign: "center" }}>{text}</Text>
    </View>
  );
}

export function ErrorText({ text }: { text: string }) {
  const { theme } = useTheme();
  if (!text) return null;
  return <Text style={{ color: theme.danger, fontSize: 12, marginBottom: 8 }}>{text}</Text>;
}

export function StaleBanner({ visible }: { visible: boolean }) {
  const { theme } = useTheme();
  if (!visible) return null;
  return (
    <View style={{ backgroundColor: theme.warning + "22", borderRadius: 10, padding: 8, marginBottom: 10 }}>
      <Text style={{ color: theme.warning, fontSize: 12, textAlign: "center" }}>
        Офлайн-режим: показаны последние загруженные данные
      </Text>
    </View>
  );
}
