import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeCoachContext } from "@/test/fixtures";

const create = vi.fn();
vi.mock("@/coach/server/anthropic", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./anthropic")>();
  return {
    ...actual,
    getAnthropic: () => ({ beta: { messages: { create } } }),
    getSystemPrompt: () => "SYSTEM",
  };
});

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

function req(body: unknown, code: string | null = "secret") {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (code) headers["x-coach-code"] = code;
  return new Request("http://localhost/api/coach/review", { method: "POST", headers, body: JSON.stringify(body) });
}

describe("POST /api/coach/review", () => {
  beforeEach(() => {
    create.mockReset();
    process.env.COACH_ACCESS_CODE = "secret";
  });

  it("401 без коду доступу і без виклику API", async () => {
    const res = await POST(req({ context: makeCoachContext() }, null));
    expect(res.status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it("401 з неправильним кодом", async () => {
    const res = await POST(req({ context: makeCoachContext() }, "wrong"));
    expect(res.status).toBe(401);
  });

  it("400 на некоректний контекст", async () => {
    const res = await POST(req({ context: { foo: 1 } }));
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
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

  it("500, якщо COACH_ACCESS_CODE не задано", async () => {
    delete process.env.COACH_ACCESS_CODE;
    const res = await POST(req({ context: makeCoachContext() }));
    expect(res.status).toBe(500);
  });
});
