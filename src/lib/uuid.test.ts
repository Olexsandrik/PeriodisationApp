import { afterEach, expect, it, vi } from "vitest";
import { uuid } from "./uuid";

afterEach(() => vi.unstubAllGlobals());

it("працює без crypto.randomUUID (http по локальній мережі)", () => {
  const real = globalThis.crypto;
  vi.stubGlobal("crypto", { getRandomValues: real.getRandomValues.bind(real) });
  const id = uuid();
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(uuid()).not.toBe(id);
});
