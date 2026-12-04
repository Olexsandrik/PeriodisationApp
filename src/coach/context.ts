import { z } from "zod";
import { CoachResponseSchema } from "./schema";

/**
 * Компактний контекст, який клієнт надсилає тренеру. Сервер валідує його цією ж схемою
 * перед викликом API — щоб у модель не потрапило сміття і не роздувався запит.
 */

const str = (max: number) => z.string().max(max);
const kg = z.number().min(0).max(1000);
const perLift = <T extends z.ZodType>(t: T) => z.object({ squat: t, bench: t, deadlift: t }).strict();
const liftEnum = z.enum(["squat", "bench", "deadlift"]);

const LiftAnalyticsSchema = z
  .object({
    e1rmCurrent: kg.nullable(),
    e1rmByWeek: z.array(z.object({ week: z.number().int(), e1rm: kg }).strict()).max(30),
    trendKgPerWeek: z.number().nullable(),
    planVsFact: z
      .object({
        matchedSets: z.number().int(),
        avgWeightDiffKg: z.number().nullable(),
        avgRepsDiff: z.number().nullable(),
        avgRpeDiff: z.number().nullable(),
      })
      .strict(),
    volumeCompletionPct: z.number().nullable(),
    tonnageCompletionPct: z.number().nullable(),
  })
  .strict();

export const AnalyticsSchema = z
  .object({
    today: str(10),
    currentWeek: z.number().int().nullable(),
    totalWeeks: z.number().int(),
    currentPhase: str(30).nullable(),
    upcomingPhases: z.array(z.object({ week: z.number().int(), phase: str(30) }).strict()).max(10),
    weeksToCompetition: z.number().nullable(),
    window: z.object({ fromDate: str(10), toDate: str(10), weeks: z.number().int() }).strict(),
    lifts: perLift(LiftAnalyticsSchema),
    avgRpeDeviation: z.number().nullable(),
    sessions: z
      .object({
        plannedInWindow: z.number().int(),
        completed: z.number().int(),
        missed: z.number().int(),
        missedDates: z.array(str(10)).max(40),
      })
      .strict(),
  })
  .strict();

const JournalSetSchema = z
  .object({ kg, reps: z.number().int().min(0).max(100), rpe: z.number().min(0).max(10).nullable(), note: str(500) })
  .strict();

const JournalExerciseSchema = z
  .object({ lift: liftEnum, planned: str(120).nullable(), sets: z.array(JournalSetSchema).max(20) })
  .strict();

const JournalEntrySchema = z
  .object({
    date: str(10),
    week: z.number().int(),
    title: str(120),
    status: z.enum(["completed", "skipped", "missed", "in_progress", "planned"]),
    notes: str(2000),
    exercises: z.array(JournalExerciseSchema).max(10),
  })
  .strict();

const PreviousRecommendationSchema = z
  .object({
    reviewDate: str(10),
    lift: str(20),
    type: str(20),
    change: str(300),
    appliesFrom: z.number().int(),
    reason: str(1000),
    status: z.enum(["pending", "applied", "rejected", "acknowledged"]),
    decidedAt: str(10).nullable(),
  })
  .strict();

export const CoachContextSchema = z
  .object({
    request: z
      .object({
        kind: z.enum(["week", "session"]),
        today: str(10),
        sessionDate: str(10).nullable(),
        sessionTitle: str(120).nullable(),
      })
      .strict(),
    athlete: z
      .object({
        bodyweightKg: kg.nullable(),
        weightClass: str(20),
        competition: z.object({ name: str(120), date: str(10).nullable() }).strict().nullable(),
        oneRepMaxKg: perLift(kg),
        goalKg: perLift(kg.nullable()),
        priorityLift: liftEnum.nullable(),
        injuries: str(2000),
        techniqueNotes: str(2000),
        equipment: z.array(str(80)).max(10),
      })
      .strict(),
    plan: z
      .object({
        type: z.enum(["block", "dup", "linear"]),
        name: str(120),
        startDate: str(10),
        currentWeekPlan: z.array(z.object({ date: str(10), title: str(120), exercises: z.array(str(120)).max(10) }).strict()).max(7),
      })
      .strict(),
    analytics: AnalyticsSchema,
    journal: z.array(JournalEntrySchema).max(25),
    previousRecommendations: z.array(PreviousRecommendationSchema).max(15),
  })
  .strict();

export type CoachContext = z.infer<typeof CoachContextSchema>;

export const ReviewRequestSchema = z.object({ context: CoachContextSchema }).strict();

export const ChatRequestSchema = z
  .object({
    context: CoachContextSchema,
    review: CoachResponseSchema,
    messages: z
      .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }).strict())
      .min(1)
      .max(40),
  })
  .strict()
  .refine((r) => r.messages[0].role === "user" && r.messages.at(-1)!.role === "user", {
    message: "Чат має починатися і закінчуватися повідомленням атлета",
  });

export type ChatRequest = z.infer<typeof ChatRequestSchema>;
