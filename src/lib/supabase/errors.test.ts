import { describe, expect, it } from "vitest";
import { authErrorMessage } from "./errors";

describe("authErrorMessage: ліміти листів", () => {
  it("інтервал на одну адресу — з кількістю секунд", () => {
    const m = authErrorMessage({ code: "over_email_send_rate_limit", message: "For security purposes, you can only request this after 27 seconds." });
    expect(m).toMatch(/27 с/);
  });
  it("загальний ліміт пошти на годину", () => {
    const m = authErrorMessage({ code: "over_email_send_rate_limit", message: "email rate limit exceeded" });
    expect(m).toMatch(/на цю годину/);
  });
});
