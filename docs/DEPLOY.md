# Деплой Demi Results

Три сценария:

| Компонент | Вариант A: свой сервер | Вариант B: Railway + Vercel |
|---|---|---|
| Backend (FastAPI + Celery) | Docker Compose | Railway (web + worker) |
| PostgreSQL, Redis | Docker Compose | Railway plugins / Supabase + managed Redis |
| Frontend (админка + витрина `/shop`) | Docker Compose (за Caddy) | **Vercel** |
| Мобильное приложение | Expo — указывает на публичный URL backend | так же |

Перед любым вариантом сгенерируйте секреты:

```bash
# JWT_SECRET и ADMIN_API_KEY — две разные длинные случайные строки
openssl rand -hex 32
openssl rand -hex 32
```

**Важно:** `JWT_SECRET` должен быть одинаковым у backend и frontend (Vercel/compose),
иначе логин будет бесконечно редиректить на `/login`.

---

## Вариант A: обычный сервер (VPS)

Нужен сервер с Docker и два DNS-домена, указывающих на его IP:
- `DOMAIN` — админка и витрина (например `crm.mydomain.com`)
- `API_DOMAIN` — backend API (например `api.mydomain.com`) — для webhooks amoCRM/Telegram
  и мобильного приложения.

```bash
git clone https://github.com/graz1p777dev/Crm
cd Crm
cp .env.example .env
nano .env    # обязательно: POSTGRES_PASSWORD, JWT_SECRET, ADMIN_API_KEY,
             # DOMAIN, API_DOMAIN, ACME_EMAIL, OPENAI_API_KEY, AMOCRM_*, TELEGRAM_*
             # DATABASE_URL оставить postgres:5432 (внутренний хост compose)
             # CORS_ORIGINS=https://$DOMAIN

docker compose -f docker-compose.prod.yml up -d --build
```

Что поднимется: PostgreSQL, Redis, backend (миграции применяются автоматически при
старте), Celery worker, Celery beat, frontend, Caddy (сам выпустит HTTPS-сертификаты).

Проверка:

```bash
curl https://api.mydomain.com/health
docker compose -f docker-compose.prod.yml logs -f backend
```

Обновление версии:

```bash
git pull && docker compose -f docker-compose.prod.yml up -d --build
```

Бэкап БД:

```bash
docker compose -f docker-compose.prod.yml exec postgres pg_dump -U demi demi_results > backup_$(date +%F).sql
```

---

## Вариант B: Railway (backend) + Vercel (frontend)

### 1. Railway — web-сервис

Создайте Railway-проект из GitHub-репозитория `graz1p777dev/Crm`:

```text
Root Directory: /
Config file: /railway.json      (Dockerfile-сборка, healthcheck /health)
```

Добавьте плагины PostgreSQL и Redis (или Supabase как Postgres — connection string
в формате `postgresql+psycopg://...`; префикс `postgres://` нормализуется автоматически).

Переменные web-сервиса:

```env
DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
JWT_SECRET=<random-hex-32>
ADMIN_API_KEY=<random-hex-32>
CORS_ORIGINS=https://your-app.vercel.app
PUBLIC_BACKEND_URL=https://your-railway-domain.up.railway.app
FRONTEND_URL=https://your-app.vercel.app

OPENAI_API_KEY=...
AMOCRM_BASE_URL=https://demicosmetics1.amocrm.ru
AMOCRM_ACCESS_TOKEN=...
TELEGRAM_BOT_TOKEN=...
TELEGRAM_MANAGER_CHAT_ID=...
TELEGRAM_ALLOWED_MANAGER_IDS=...
TELEGRAM_WEBHOOK_SECRET=...

RUN_MIGRATIONS_ON_STARTUP=true    # на первый деплой; после успешных миграций → false
RUN_WORKER_IN_WEB=false
```

### 2. Railway — worker-сервис

Второй сервис из того же репозитория:

```text
Root Directory: /
Config file: /backend/railway.worker.json
```

Worker запускается с флагом `-B` — celery beat (напоминания о консультациях) работает
внутри него, отдельный beat-сервис не нужен. Worker не должен быть публичным.
Переменные — те же, что у web (минимум `DATABASE_URL`, `REDIS_URL`, `OPENAI_API_KEY`,
`AMOCRM_*`, `TELEGRAM_*`).

Если тариф не позволяет второй сервис — временно на web-сервисе:

```env
RUN_WORKER_IN_WEB=true
CELERY_CONCURRENCY=2
```

### 3. Vercel — frontend

Подробно: [VERCEL_DEPLOY.md](../VERCEL_DEPLOY.md). Кратко:

```text
Import repo: graz1p777dev/Crm
Framework: Next.js
Root Directory: frontend
```

Переменные Vercel:

```env
BACKEND_API_URL=https://your-railway-domain.up.railway.app
BACKEND_ADMIN_API_KEY=<тот же ADMIN_API_KEY, что на Railway>
JWT_SECRET=<тот же JWT_SECRET, что на Railway>
NEXT_PUBLIC_API_BASE_URL=/api/backend
```

Браузер ходит только на Vercel; серверный прокси `/api/backend/*` добавляет
`X-Admin-API-Key` и пересылает на Railway. Витрина `/shop` публичная.

---

## После первого деплоя (любой вариант)

### 1. Создать первого пользователя админки

```bash
curl -X POST https://<BACKEND>/admin/crm-users \
  -H "X-Admin-API-Key: $ADMIN_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "STRONG-PASSWORD", "is_admin": true}'
```

Дальше входите на `https://<FRONTEND>/login` и создавайте остальных пользователей
на странице настроек.

### 2. Подключить webhooks

```bash
# amoCRM → Настройки → Webhooks:
https://<BACKEND>/webhooks/amocrm

# Telegram:
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook?url=https://<BACKEND>/webhooks/telegram/$TELEGRAM_WEBHOOK_SECRET"
```

### 3. Первичная настройка товароучета

В админке: Склады → создать склад → Товары → категории/бренды/товары →
Закупки → первая закупка → приемка. Витрина `https://<FRONTEND>/shop` начнет
показывать товары в наличии.

### 4. Мобильное приложение

```bash
cd mobile && npm install && npm start
```

На экране входа: «Адрес сервера» → `https://<BACKEND>` (Railway-домен или
`https://api.mydomain.com`). Логин/пароль — от пользователя из шага 1.
Сборка релизов: `npx eas build -p android` / `-p ios` (нужен аккаунт Expo).

### 5. Уведомления по расписанию (опционально)

`POST /admin/notifications/scan` проверяет низкие остатки и сроки годности.
Можно дергать раз в час любым планировщиком:

```bash
curl -X POST https://<BACKEND>/admin/notifications/scan -H "X-Admin-API-Key: $ADMIN_API_KEY"
```

---

## Чек-лист безопасности

- [ ] `JWT_SECRET` и `ADMIN_API_KEY` — случайные, не из примеров
- [ ] `RUN_MIGRATIONS_ON_STARTUP=false` после первого деплоя (Railway)
- [ ] `CORS_ORIGINS` — только реальные домены frontend
- [ ] Postgres/Redis не торчат наружу (compose-prod не публикует их порты)
- [ ] Секреты только в env/секрет-хранилищах, не в коде
