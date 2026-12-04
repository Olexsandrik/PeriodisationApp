import { requireUser } from "@/coach/server/access";
import { hasSharedKey } from "@/coach/server/anthropic";

const LIMITS = { reviews: 3, chats: 30 }; // мають збігатися з consume_coach_quota у міграції

/** Чи є спільний ключ і скільки викликів із денного ліміту лишилось сьогодні. */
export async function GET() {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv" }).format(new Date());
  const { data } = await auth.supabase.from("coach_usage").select("reviews, chats").eq("day", today).maybeSingle();
  const used = { reviews: data?.reviews ?? 0, chats: data?.chats ?? 0 };
  return Response.json(
    {
      sharedKey: hasSharedKey(),
      remaining: { reviews: Math.max(0, LIMITS.reviews - used.reviews), chats: Math.max(0, LIMITS.chats - used.chats) },
      limits: LIMITS,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
