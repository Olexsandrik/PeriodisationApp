# Періодизація — пауерліфтинг

PWA для пауерліфтера: генерує план до змагань (блокова, хвилеподібна DUP або лінійна періодизація), веде щоденник тренувань (вага, повтори, RPE, нотатки) і дає розбір від AI-тренера на Claude.

Принцип: **AI-тренер ніколи не змінює план сам.** Він повертає структуровані рекомендації, а атлет застосовує або відхиляє кожну. Застосування проходить через генератор, який перевіряє межі: не вище 100% e1RM, навантаження змінюється не більше ніж на ±10% за раз.

## Запуск

```bash
npm install
cp .env.example .env.local   # заповнити ANTHROPIC_API_KEY і COACH_ACCESS_CODE
npm run dev                  # http://localhost:3000
```

| Команда | Що робить |
|---|---|
| `npm run dev` | дев-сервер |
| `npm test` | тести Vitest (генератор, аналітика, межі рекомендацій, схема, route-и з моком API, репозиторії) |
| `npm run typecheck` | перевірка TypeScript |
| `npm run lint` | ESLint |
| `npm run build` | продакшн-збірка |

### Змінні середовища

| Змінна | Призначення |
|---|---|
| `ANTHROPIC_API_KEY` | ключ Claude API. Використовується лише в route handler-ах на сервері, у клієнтський бандл не потрапляє. |
| `COACH_ACCESS_CODE` | код доступу до тренера, поки немає авторизації. Без нього будь-хто з посиланням міг би витрачати кредити API. |
| `COACH_MODEL` | необов'язково; за замовчуванням `claude-sonnet-5-5` (див. `src/config/ai.ts`). |

## Деплой на Vercel

1. Імпортувати репозиторій на vercel.com → New Project (фреймворк визначиться як Next.js).
2. Settings → Environment Variables: додати `ANTHROPIC_API_KEY` і `COACH_ACCESS_CODE` (Production + Preview).
3. Deploy. На телефоні відкрити сайт → «Поділитися» → «На початковий екран».
4. У застосунку: Профіль → AI-тренер → ввести код доступу.

## Архітектура

```
src/
  domain/entities.ts        сутності (id UUID, userId, createdAt/updatedAt)
  data/
    repositories.ts         інтерфейси ProfileRepository, PlanRepository, LogRepository, CoachReviewRepository
    dexie/                  реалізація на IndexedDB (Dexie)
    index.ts                getRepositories() — єдина точка вибору сховища
  generator/
    templates.ts, generate.ts   план від дати змагань назад: фази, deload, пікінг, опенери
    adjust.ts                   applyRecommendation — застосування рекомендацій з межами
  analytics/                e1RM (таблиця RPE) і тренд, план vs факт, відхилення RPE, % обсягу, пропуски
  coach/
    schema.ts               Zod-схема відповіді тренера + JSON Schema інструмента submit_review
    context.ts              Zod-схема контексту, який іде в AI
    buildContext.ts         компактний JSON: профіль, фаза, аналітика, щоденник за 3 тижні, попередні поради
    server/                 виклик Claude API, перевірка коду доступу
  app/                      екрани і route handler-и /api/coach/{review,chat,verify}
prompts/coach-system.md     системний промпт тренера (не в коді)
```

### Як працює розбір

1. Код рахує аналітику детерміновано (`src/analytics`).
2. Клієнт збирає компактний контекст (`buildCoachContext`) і надсилає на `/api/coach/review` із заголовком `x-coach-code`.
3. Сервер валідує контекст Zod-схемою, викликає `claude-sonnet-5-5` з інструментом `submit_review` (`strict: true`). Відповідь валідується `CoachResponseSchema`; якщо формат хибний, робиться один повтор із поясненням помилки.
   - Примусовий `tool_choice` ця модель не підтримує, тому `tool_choice: auto` + явна інструкція.
   - Увімкнено серверний fallback на випадок відмови моделі (`fallbacks: "default"`).
4. Розбір зберігається локально разом зі знімком контексту. Рекомендації load/volume/deload показуються як diff перед застосуванням, а застосування записує ревізію плану, яку можна відкотити.
5. Чат після розбору (`/api/coach/chat`) стрімить відповідь із тим самим контекстом.
6. Статуси попередніх рекомендацій (застосовано / відхилено) потрапляють у контекст наступного розбору.

## Як додати авторизацію (Supabase)

Дані вже готові до перенесення: кожна сутність має UUID `id`, `userId`, `createdAt`, `updatedAt`, а вкладені дані зберігаються окремими таблицями. UI, генератор і тренер працюють лише через інтерфейси з `src/data/repositories.ts`.

1. **Проєкт Supabase.** Створити проєкт, увімкнути Auth (email magic link або OAuth). Встановити пакети:
   ```bash
   npm install @supabase/supabase-js @supabase/ssr
   ```
   Додати `NEXT_PUBLIC_SUPABASE_URL` і `NEXT_PUBLIC_SUPABASE_ANON_KEY` в `.env.local` та Vercel.

2. **Таблиці.** Для кожної таблиці з `src/data/dexie/db.ts` створити таблицю Postgres (snake_case), наприклад:
   ```sql
   create table plans (
     id uuid primary key,
     user_id uuid not null references auth.users(id) on delete cascade,
     name text not null,
     type text not null check (type in ('block','dup','linear')),
     start_date date not null,
     competition_date date,
     total_weeks int not null,
     days_per_week int not null,
     one_rep_max_kg jsonb not null,
     active boolean not null default true,
     revision int not null default 0,
     created_at timestamptz not null default now(),
     updated_at timestamptz not null default now()
   );
   alter table plans enable row level security;
   create policy "own rows" on plans for all
     using (user_id = auth.uid()) with check (user_id = auth.uid());
   ```
   Так само створити `profiles`, `plan_weeks`, `planned_sessions`, `planned_exercises`, `plan_revisions`, `workout_logs`, `logged_sets`, `coach_reviews` (поля `context`, `response`, `decisions` — `jsonb`) і `coach_messages`, кожну з RLS-політикою `user_id = auth.uid()` та індексами на FK (`plan_id`, `session_id`, `log_id`, `review_id`).

3. **Репозиторії.** Створити `src/data/supabase/repositories.ts` з функцією `createSupabaseRepositories(client, userId)`, яка реалізує ті самі чотири інтерфейси (мапінг camelCase ↔ snake_case). Операції `saveGenerated`, `applyChanges` і `revertRevision` мають бути атомарними: зробити їх Postgres-функціями (`rpc`).

4. **Підключення.** У `src/data/index.ts` повертати Supabase-реалізацію з `session.user.id` замість `LOCAL_USER_ID`. Додати екран входу і перенаправлення на нього, якщо сесії немає.

5. **Перенесення локальних даних.** Під час першого входу: прочитати всі таблиці Dexie, замінити `userId: "local"` на `session.user.id` і зробити `upsert` (id лишаються тими самими UUID). Після успіху очистити IndexedDB.

6. **Тренер.** У route handler-ах замінити `checkAccess` (код доступу) на перевірку сесії Supabase (`createServerClient` з `@supabase/ssr` → `auth.getUser()`), а `COACH_ACCESS_CODE` прибрати. Можна додати ліміт розборів на користувача за день.

7. **Тести.** Прогнати контрактні тести з `src/data/repositories.contract.test.ts` і для Supabase-реалізації (на тестовому проєкті або локальному `supabase start`).
