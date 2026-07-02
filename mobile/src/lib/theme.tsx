/** Светлая/тёмная тема в стиле веб-админки (CSS-переменные → объект темы). */
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useState } from "react";
import { useColorScheme } from "react-native";

export type Theme = {
  dark: boolean;
  bg: string;
  bg2: string;
  bg3: string;
  border: string;
  text: string;
  text2: string;
  text3: string;
  primary: string;
  danger: string;
  success: string;
  warning: string;
};

const dark: Theme = {
  dark: true,
  bg: "#0B0E14",
  bg2: "#12161F",
  bg3: "#1A2029",
  border: "#242B36",
  text: "#EDF0F4",
  text2: "#B7BFCC",
  text3: "#71798A",
  primary: "#3B82F6",
  danger: "#EF4444",
  success: "#10B981",
  warning: "#F59E0B",
};

const light: Theme = {
  dark: false,
  bg: "#F6F7F9",
  bg2: "#FFFFFF",
  bg3: "#EEF1F5",
  border: "#E3E7ED",
  text: "#111827",
  text2: "#374151",
  text3: "#8A93A3",
  primary: "#2563EB",
  danger: "#DC2626",
  success: "#059669",
  warning: "#D97706",
};

type ThemeContextValue = { theme: Theme; mode: "system" | "light" | "dark"; setMode: (m: "system" | "light" | "dark") => void };

const ThemeContext = createContext<ThemeContextValue>({ theme: dark, mode: "system", setMode: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<"system" | "light" | "dark">("system");

  useEffect(() => {
    AsyncStorage.getItem("theme_mode").then(saved => {
      if (saved === "light" || saved === "dark" || saved === "system") setModeState(saved);
    });
  }, []);

  const setMode = (m: "system" | "light" | "dark") => {
    setModeState(m);
    AsyncStorage.setItem("theme_mode", m).catch(() => {});
  };

  const effective = mode === "system" ? (system ?? "dark") : mode;
  return (
    <ThemeContext.Provider value={{ theme: effective === "dark" ? dark : light, mode, setMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
