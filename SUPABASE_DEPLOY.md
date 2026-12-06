# Деплой серверной части на Supabase Free Tier

Проект включает готовую Edge Function `supabase/functions/visualize/index.ts`, оптимизированную под лимиты бесплатного тарифа Supabase (быстрый Deno Web `fetch`, клиентское сжатие фото комнаты и текстур, отсутствие тяжёлых зависимостей).

## Шаг 1. Создайте проект в Supabase

1. Перейдите на https://supabase.com/dashboard и создайте новый проект на тарифе **Free**.
2. В разделе **Project Settings → General** скопируйте **Reference ID** (например, `abcdefghijklmno`).
3. В разделе **Project Settings → API** скопируйте **Project URL** и **anon public** ключ.

## Шаг 2. Привяжите проект и задайте секрет `GEMINI_API_KEY`

В терминале PowerShell из папки `d:\Redev\InRoomAI`:

```powershell
# Авторизация в Supabase CLI
npx.cmd supabase login

# Привязка локальной папки к вашему облачному проекту
npx.cmd supabase link --project-ref <ВАШ_PROJECT_REF>

# Сохранение ключа Gemini API в зашифрованных секретах Supabase
npx.cmd supabase secrets set GEMINI_API_KEY=<ВАШ_КЛЮЧ_GEMINI>

# (Опционально) переопределение моделей
npx.cmd supabase secrets set GEMINI_FLASH_MODEL=gemini-2.5-flash-image GEMINI_PRO_MODEL=gemini-3-pro-image-preview
```

## Шаг 3. Задеплойте Edge Function

```powershell
npx.cmd supabase functions deploy visualize --no-verify-jwt
```

После деплоя ваша функция будет доступна по адресу:
`https://<ВАШ_PROJECT_REF>.supabase.co/functions/v1/visualize`

Проверить, что функция жива и видит ключ:
Откройте этот URL в браузере (GET-запрос вернёт `{ "ok": true, "hasApiKey": true, ... }`).

## Шаг 4. Подключите тестовый магазин к Supabase

Создайте файл `.env` в корне `d:\Redev\InRoomAI` (на основе `.env.example`) и укажите:

```env
VITE_API_ENDPOINT=https://<ВАШ_PROJECT_REF>.supabase.co/functions/v1/visualize
VITE_SUPABASE_ANON_KEY=<ВАШ_ANON_PUBLIC_KEY>
```

Затем запустите магазин (`npm.cmd run dev:store`) — все запросы примерки и все визуалы материалов из корзины пойдут напрямую через ваш облачный сервер Supabase Free Tier!
