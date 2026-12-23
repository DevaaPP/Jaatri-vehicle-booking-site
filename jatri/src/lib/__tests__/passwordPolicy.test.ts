import { describe, expect, it } from "vitest";
import { passwordPolicy } from "@/lib/passwordPolicy";

describe("new password policy", () => {
  it("enforces twelve characters and each separate character requirement", () => {
    for (const password of [
      "GreenHill1!", "greenhills1!", "GREENHILLS1!", "GreenHills!!", "GreenHills12", "Green Hills1",
    ]) expect(passwordPolicy(password).valid, password).toBe(false);
    expect(passwordPolicy("GreenHills1!").valid).toBe(true);
    expect(passwordPolicy("password1234").valid).toBe(false);
    expect(passwordPolicy("aaaaaaaaaaaa").valid).toBe(false);
    expect(passwordPolicy("GreenHills1!").requirements.every(rule => rule.met)).toBe(true);
  });
  it("counts Unicode correctly and rejects values beyond bcrypt's actual UTF-8 limit", () => {
    expect(passwordPolicy("Aa1! নদী পাহাৰ").valid).toBe(true);
    expect(passwordPolicy("Aa1!" + "🌿".repeat(19)).withinLimit).toBe(false);
    expect(passwordPolicy("Aa1!" + "x".repeat(68)).valid).toBe(true);
    const overlong = passwordPolicy("Aa1!" + "x".repeat(69));
    expect(overlong.valid).toBe(false);
    expect(overlong.message).toBe("Password is too long. Use a shorter password.");
    expect(overlong.requirements.every(rule => rule.met)).toBe(true);
  });
  it("allows spaces without treating them as symbols", () => {
    expect(passwordPolicy(" Green hills1! ").valid).toBe(true);
    expect(passwordPolicy(" Green hills1 ").valid).toBe(false);
  });
});
