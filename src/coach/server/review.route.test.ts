import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeCoachContext } from "@/test/fixtures";

const create = vi.fn();
const getAnthropic = vi.fn<(key?: string) => unknown>(() => ({ beta: { messages: { create } } }));
vi.mock("@/coach/server/anthropic", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./anthropic")>();
  return {
    ...actual,
    getAnthropic: (key?: string) => getAnthropic(key),
    getSystemPrompt: () => "SYSTEM",
  };
});

// Сесія та ліміт Supabase.
const auth = { user: { id: "u1" } as { id: string } | null, quota: { allowed: true, remaining: 2, limit: 3 } };
const rpc = vi.fn(async () => ({ data: auth.quota, error: null }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: async () => ({
    auth: { getUser: async () => ({ data: { user: auth.user }, error: auth.user ? null : { message: "no session" } }) },
    rpc,
  }),
}));

const { POST } = await import("@/app/api/coach/review/route");

const goodReview = {
  summary: "Норм",
  positives: [],
  concerns: ["RPE вище плану"],
  recommendations: [
    { lift: "squat", type: "load", change: { description: "-5%", kind: "percent", value: -5 }, appliesFrom: 3, reason: "RPE +1" },
  ],
  questions: [],
  safetyFlag: false,
};

function toolMessage(input: unknown, stop = "tool_use") {
  return {
    model: "claude-sonnet-5-5",
    stop_reason: stop,
    content: [{ type: "tool_use", id: "tu_1", name: "submit_review", input }],
  };
}

const OWN_KEY = "sk-ant-api03-" + "x".repeat(40);

function req(body: unknown, extra: Record<string, string> = {}) {
  return new Request("http://localhost/api/coach/review", {
    method: "POST",
    headers: { "content-type": "application/json", ...extra },
    body: JSON.stringify(body),
  });
}

describe("POST /api/coach/review", () => {
  beforeEach(() => {
    create.mockReset();
    rpc.mockClear();
    getAnthropic.mockClear();
    process.env.ANTHROPIC_API_KEY = "shared-test-key";
    auth.user = { id: "u1" };
    auth.quota = { allowed: true, remaining: 2, limit: 3 };
  });

  it("401 без входу і без виклику API та ліміту", async () => {
    auth.user = null;
    const res = await POST(req({ context: makeCoachContext() }));
    expect(res.status).toBe(401);
    expect(create).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("429, коли денний ліміт вичерпано", async () => {
    auth.quota = { allowed: false, remaining: 0, limit: 3 };
    const res = await POST(req({ context: makeCoachContext() }));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/Ліміт/);
    expect(create).not.toHaveBeenCalled();
  });

  it("400 на некоректний контекст — ліміт не списується", async () => {
    const res = await POST(req({ context: { foo: 1 } }));
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("списує ліміт типу review", async () => {
    create.mockResolvedValueOnce(toolMessage(goodReview));
    await POST(req({ context: makeCoachContext() }));
    expect(rpc).toHaveBeenCalledWith("consume_coach_quota", { kind: "review" });
  });

  it("повертає валідований розбір; параметри запиту правильні", async () => {
    create.mockResolvedValueOnce(toolMessage(goodReview));
    const res = await POST(req({ context: makeCoachContext() }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.response).toEqual(goodReview);

    const params = create.mock.calls[0][0];
    expect(params.model).toBe("claude-sonnet-5-5");
    expect(params.tool_choice).toEqual({ type: "auto" });
    expect(params.tools[0]).toMatchObject({ name: "submit_review", strict: true });
    expect(params.fallbacks).toBe("default");
    expect(params.system[0].text).toBe("SYSTEM");
  });

  it("невалідна відповідь → повтор з tool_result помилкою → успіх", async () => {
    create.mockResolvedValueOnce(toolMessage({ ...goodReview, safetyFlag: "так" }));
    create.mockResolvedValueOnce(toolMessage(goodReview));
    const res = await POST(req({ context: makeCoachContext() }));
    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(2);
    const retry = create.mock.calls[1][0].messages.at(-1);
    expect(retry.content[0]).toMatchObject({ type: "tool_result", is_error: true, tool_use_id: "tu_1" });
  });

  it("двічі невалідна відповідь → 502", async () => {
    create.mockResolvedValue({ model: "m", stop_reason: "end_turn", content: [{ type: "text", text: "Ось розбір..." }] });
    const res = await POST(req({ context: makeCoachContext() }));
    expect(res.status).toBe(502);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("відмова моделі → 422", async () => {
    create.mockResolvedValueOnce({ model: "m", stop_reason: "refusal", content: [] });
    const res = await POST(req({ context: makeCoachContext() }));
    expect(res.status).toBe(422);
  });

  it("власний ключ: використовується для запиту, ліміт не списується", async () => {
    create.mockResolvedValueOnce(toolMessage(goodReview));
    const res = await POST(req({ context: makeCoachContext() }, { "x-anthropic-key": OWN_KEY }));
    expect(res.status).toBe(200);
    expect(getAnthropic).toHaveBeenCalledWith(OWN_KEY);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("власний ключ працює навіть коли ліміт вичерпано", async () => {
    auth.quota = { allowed: false, remaining: 0, limit: 3 };
    create.mockResolvedValueOnce(toolMessage(goodReview));
    const res = await POST(req({ context: makeCoachContext() }, { "x-anthropic-key": OWN_KEY }));
    expect(res.status).toBe(200);
  });

  it("ключ неправильного формату → 400 без виклику API", async () => {
    const res = await POST(req({ context: makeCoachContext() }, { "x-anthropic-key": "hello" }));
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("без спільного й без власного ключа → 503 з порадою додати ключ", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(req({ context: makeCoachContext() }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/Налаштуваннях/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("спільний ключ: клієнт без власного ключа", async () => {
    create.mockResolvedValueOnce(toolMessage(goodReview));
    await POST(req({ context: makeCoachContext() }));
    expect(getAnthropic).toHaveBeenCalledWith(undefined);
  });
});
