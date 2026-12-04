# Періодизація — пауерліфтинг

PWA для пауерліфтера: генерує план до змагань (блокова, хвилеподібна DUP або лінійна періодизація), веде щоденник тренувань (вага, повтори, RPE, нотатки) і дає розбір від AI-тренера на Claude.

**Демо:** https://periodisation-app.vercel.app — реєстрація з підтвердженням через пошту.

Принцип: **AI-тренер ніколи не змінює план сам.** Він повертає структуровані рекомендації, а атлет застосовує або відхиляє кожну. Застосування проходить через генератор, який перевіряє межі: не вище 100% e1RM, навантаження змінюється не більше ніж на ±10% за раз.

## Запуск

```bash
npm install
cp .env.example .env.local   # заповнити Supabase URL/ключ і ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3000
npm run dev:phone            # те саме, доступне з телефону в тій самій Wi-Fi
```

| Команда | Що робить |
|---|---|
| `npm test` | тести Vitest (генератор, аналітика, межі рекомендацій, схема, route-и з моком API і Supabase, мапінг, репозиторії) |
| `npm run typecheck` / `npm run lint` / `npm run build` | перевірки й збірка |

### Змінні середовища

| Змінна | Призначення |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API. Публічні: доступ до даних обмежують RLS-політики. |
| `ANTHROPIC_API_KEY` | ключ Claude API, лише на сервері. Без нього AI-тренер відповідає помилкою, решта працює. |
| `COACH_MODEL` | необов'язково; за замовчуванням `claude-sonnet-5-5` (`src/config/ai.ts`). |

## Акаунти та дані (Supabase)

- Вхід email + пароль, **підтвердження через пошту** (`/auth/confirm`), відновлення пароля (`/auth/reset`).
- Профіль, план, щоденник, ревізії плану — у Postgres; кожна таблиця з RLS `user_id = auth.uid()`.
- Фото профілю — bucket `avatars` (публічне читання, запис лише у власну папку `<user_id>/`), стискається в браузері до 512×512.
- Розбори й чат AI-тренера — на пристрої; у базі лише лічильник викликів для ліміту.

Схема — `supabase/migrations`. Застосувати до проєкту:

```bash
supabase link --project-ref <ref>
supabase db push
supabase config push   # site_url, redirect URLs, політика паролів
```

### Пошта
Вбудована пошта Supabase надсилає лише кілька листів на годину, а на безкоштовному тарифі не дозволяє змінювати шаблони — тому зараз приходить стандартний англійський лист, і `/auth/confirm` приймає його `?code=` посилання (на іншому пристрої пошта все одно підтверджується, людину просять увійти). Для ширшого запуску: підключити власний SMTP (напр. Resend) у Supabase → Auth → SMTP і розкоментувати українські шаблони в `supabase/config.toml` (`supabase/templates/*.html`, посилання з `token_hash` працюють на будь-якому пристрої).

## Деплой (Vercel)

Проєкт `periodisation-app` (production: https://periodisation-app.vercel.app). Змінні Supabase задані у Vercel для всіх середовищ; `ANTHROPIC_API_KEY` — Project → Settings → Environment Variables. Після зміни домену оновити `site_url` і `additional_redirect_urls` у `supabase/config.toml` і виконати `supabase config push`.

## Архітектура

```
src/
  domain/entities.ts        сутності (id UUID, userId, createdAt/updatedAt)
  data/
    repositories.ts         інтерфейси ProfileRepository, PlanRepository, LogRepository, CoachReviewRepository
    supabase/               профіль, план, щоденник у Postgres (мапінг camelCase ↔ snake_case, RPC)
    dexie/                  IndexedDB: розбори й чат тренера (лишаються на пристрої)
    importLocal.ts          перенесення даних, створених до появи акаунтів
    index.ts                initRepositories(userId) / getRepositories()
  generator/
    templates.ts, generate.ts   план від дати змагань назад: фази, deload, пікінг, опенери
    adjust.ts                   applyRecommendation — застосування рекомендацій з межами
  analytics/                e1RM (таблиця RPE) і тренд, план vs факт, відхилення RPE, % обсягу, пропуски
  coach/
    schema.ts               Zod-схема відповіді тренера + JSON Schema інструмента submit_review
    context.ts              Zod-схема контексту, який іде в AI
    buildContext.ts         компактний JSON: профіль, фаза, аналітика, щоденник за 3 тижні, попередні поради
    server/                 виклик Claude API, перевірка сесії й денного ліміту
  app/                      екрани, /login, /auth/confirm, /auth/reset, /api/coach/{review,chat}
  proxy.ts                  оновлення сесії Supabase і редирект неавторизованих на /login
prompts/coach-system.md     системний промпт тренера (не в коді)
supabase/                   міграції (таблиці, RLS, RPC, ліміт тренера, bucket avatars), config.toml, шаблони листів
```

### Як працює розбір

1. Код рахує аналітику детерміновано (`src/analytics`).
2. Клієнт збирає компактний контекст (`buildCoachContext`) і надсилає на `/api/coach/review` (сесія — у cookies).
3. Сервер перевіряє вхід (401), валідує контекст Zod-схемою, списує денний ліміт (`consume_coach_quota`: 3 розбори й 30 повідомлень чату; 429 після вичерпання), викликає `claude-sonnet-5-5` з інструментом `submit_review` (`strict: true`). Відповідь валідується `CoachResponseSchema`; якщо формат хибний, робиться один повтор із поясненням помилки.
   - Примусовий `tool_choice` ця модель не підтримує, тому `tool_choice: auto` + явна інструкція.
   - Увімкнено серверний fallback на випадок відмови моделі (`fallbacks: "default"`).
4. Розбір зберігається на пристрої (IndexedDB) разом зі знімком контексту — у базу тексти розборів не потрапляють. Рекомендації load/volume/deload показуються як diff перед застосуванням, а застосування записує ревізію плану, яку можна відкотити.
5. Чат після розбору (`/api/coach/chat`) стрімить відповідь із тим самим контекстом.
6. Статуси попередніх рекомендацій (застосовано / відхилено) потрапляють у контекст наступного розбору.
