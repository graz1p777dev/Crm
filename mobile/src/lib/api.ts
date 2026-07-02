/**
 * API-клиент: тот же Backend API, что и веб-версия.
 * - Авторизация через Bearer JWT (тот же /auth/login).
 * - Офлайн-кэш: GET-ответы сохраняются в AsyncStorage; при отсутствии сети
 *   возвращаются последние данные с флагом stale.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "crm_token";
const BASE_URL_KEY = "backend_url";
const DEFAULT_BASE_URL = "http://localhost:8000";

let cachedToken: string | null = null;
let cachedBaseUrl: string | null = null;

export async function getBaseUrl(): Promise<string> {
  if (cachedBaseUrl) return cachedBaseUrl;
  cachedBaseUrl = (await AsyncStorage.getItem(BASE_URL_KEY)) || DEFAULT_BASE_URL;
  return cachedBaseUrl;
}

export async function setBaseUrl(url: string): Promise<void> {
  cachedBaseUrl = url.replace(/\/+$/, "");
  await AsyncStorage.setItem(BASE_URL_KEY, cachedBaseUrl);
}

export async function getToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  cachedToken = await SecureStore.getItemAsync(TOKEN_KEY);
  return cachedToken;
}

export async function setToken(token: string | null): Promise<void> {
  cachedToken = token;
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, method: string, body?: unknown): Promise<T> {
  const base = await getBaseUrl();
  const token = await getToken();
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401) {
    await setToken(null);
    throw new ApiError(401, "Сессия истекла. Войдите заново.");
  }
  if (!response.ok) {
    let detail = `Ошибка ${response.status}`;
    try {
      const data = await response.json();
      if (data?.detail) detail = String(data.detail);
    } catch {
      /* not json */
    }
    throw new ApiError(response.status, detail);
  }
  return response.json();
}

export type CachedResult<T> = { data: T; stale: boolean };

/** GET с офлайн-кэшированием последних данных. */
export async function apiGet<T>(path: string): Promise<CachedResult<T>> {
  const cacheKey = `cache:${path}`;
  try {
    const data = await request<T>(path, "GET");
    AsyncStorage.setItem(cacheKey, JSON.stringify(data)).catch(() => {});
    return { data, stale: false };
  } catch (err) {
    if (err instanceof ApiError) throw err; // ошибка сервера/авторизации — не маскируем кэшем
    const cached = await AsyncStorage.getItem(cacheKey); // сеть недоступна — офлайн-режим
    if (cached) return { data: JSON.parse(cached) as T, stale: true };
    throw err;
  }
}

export async function apiJson<T>(path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<T> {
  return request<T>(path, method, body);
}

export async function login(username: string, password: string): Promise<{ username: string; is_admin: boolean; role?: string }> {
  const base = await getBaseUrl();
  const response = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) {
    let detail = "Неверный логин или пароль";
    try {
      const data = await response.json();
      if (data?.detail) detail = String(data.detail);
    } catch {
      /* not json */
    }
    throw new ApiError(response.status, detail);
  }
  const data = await response.json();
  if (!data.token) throw new ApiError(500, "Backend не вернул токен. Обновите backend до последней версии.");
  await setToken(data.token);
  return data;
}

export async function logout(): Promise<void> {
  await setToken(null);
}
