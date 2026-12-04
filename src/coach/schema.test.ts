import { describe, expect, it } from "vitest";
import { COACH_TOOL_INPUT_SCHEMA, CoachResponseSchema, RECOMMENDATION_TYPES } from "./schema";

const valid = {
  summary: "Тиждень пройшов за планом.",
  positives: ["Присід: RPE на 0.5 нижче плану"],
  concerns: [],
  recommendations: [
    {
      lift: "squat",
      type: "load",
      change: { description: "+2.5%", kind: "percent", value: 2.5 },
      appliesFrom: 3,
      reason: "RPE стабільно нижче плану",
    },
  ],
  questions: [],
  safetyFlag: false,
};

describe("CoachResponseSchema", () => {
  it("приймає валідну відповідь", () => {
    expect(CoachResponseSchema.parse(valid)).toEqual(valid);
  });

  it("відхиляє зайві поля", () => {
    expect(CoachResponseSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  });

  it("відхиляє більше 3 рекомендацій", () => {
    const recs = Array(4).fill(valid.recommendations[0]);
    expect(CoachResponseSchema.safeParse({ ...valid, recommendations: recs }).success).toBe(false);
  });

  it("відхиляє невідомий type", () => {
    const bad = { ...valid, recommendations: [{ ...valid.recommendations[0], type: "magic" }] };
    expect(CoachResponseSchema.safeParse(bad).success).toBe(false);
  });

  it("відхиляє невідповідність type і kind", () => {
    const bad = {
      ...valid,
      recommendations: [{ ...valid.recommendations[0], type: "volume", change: { description: "+5%", kind: "percent", value: 5 } }],
    };
    expect(CoachResponseSchema.safeParse(bad).success).toBe(false);
  });

  it("відхиляє розвантаження з підвищенням", () => {
    const bad = {
      ...valid,
      recommendations: [{ ...valid.recommendations[0], type: "deload", change: { description: "+5%", kind: "percent", value: 5 } }],
    };
    expect(CoachResponseSchema.safeParse(bad).success).toBe(false);
  });

  it("відхиляє відсутній safetyFlag", () => {
    const rest: Partial<typeof valid> = { ...valid };
    delete rest.safetyFlag;
    expect(CoachResponseSchema.safeParse(rest).success).toBe(false);
  });

  it("JSON Schema для tool відповідає Zod-схемі", () => {
    const zodKeys = Object.keys(CoachResponseSchema.shape).sort();
    expect([...COACH_TOOL_INPUT_SCHEMA.required].sort()).toEqual(zodKeys);
    expect(Object.keys(COACH_TOOL_INPUT_SCHEMA.properties).sort()).toEqual(zodKeys);
    expect(COACH_TOOL_INPUT_SCHEMA.properties.recommendations.items.properties.type.enum).toEqual([...RECOMMENDATION_TYPES]);
  });
});
