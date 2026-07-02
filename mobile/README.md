# Demi Results Mobile

Кроссплатформенное мобильное приложение (Android + iOS) на Expo / React Native.
Работает с тем же Backend API, что и веб-админка — бизнес-логика не дублируется.

## Запуск

```bash
cd mobile
npm install
npm start          # Expo Dev Server → Expo Go или dev-build
npm run android    # эмулятор/устройство Android
npm run ios        # симулятор iOS (macOS)
npm run typecheck  # проверка типов
```

При первом входе нажмите «Адрес сервера» на экране логина и укажите URL backend
(например `https://your-backend.up.railway.app`). Логин/пароль — те же, что в админке
(`crm_users`).

## Как устроено

- `src/lib/api.ts` — клиент API: Bearer JWT (SecureStore) + офлайн-кэш GET-ответов
  в AsyncStorage (без сети показываются последние данные).
- `src/lib/auth.tsx` — контекст авторизации (вход через `/auth/login`, токен из ответа).
- `src/lib/theme.tsx` — светлая/тёмная/системная тема.
- `app/` — экраны (expo-router): табы Главная / Товары / Заказы / CRM / Ещё +
  стеки: карточка товара, чат, клиенты, остатки, закупки, склады, поставщики,
  аналитика, уведомления, настройки.

## Требования к backend

Backend должен быть обновлен до версии с поддержкой Bearer-токена:
`/auth/login` возвращает `token`, а middleware `/admin/*` принимает
`Authorization: Bearer <token>` наравне с `X-Admin-API-Key`.
