import { describe, expect, it } from "vitest";
import { passwordPolicy } from "@/lib/passwordPolicy";

describe("new password policy", () => {
  it("rejects short passwords and accepts a long passphrase without arbitrary character classes", () => {
    expect(passwordPolicy("short123!").valid).toBe(false);
    expect(passwordPolicy("greenforest").valid).toBe(false);
    expect(passwordPolicy("green forest").valid).toBe(true);
    expect(passwordPolicy("password1234").valid).toBe(false);
    expect(passwordPolicy("a calm green garden").valid).toBe(true);
    expect(passwordPolicy("passwordpassword").valid).toBe(false);
    expect(passwordPolicy("aaaaaaaaaaaaaaaa").valid).toBe(false);
  });
  it("counts Unicode code points and bcrypt's UTF-8 byte limit accurately", () => {
    expect(passwordPolicy("নদী পাহাৰ আকাশ সেউজীয়া").valid).toBe(true);
    expect(passwordPolicy("🌿".repeat(19)).withinLimit).toBe(false);
    expect(passwordPolicy("a".repeat(63) + "b".repeat(9)).withinLimit).toBe(true);
    expect(passwordPolicy("a".repeat(63) + "b".repeat(10)).withinLimit).toBe(false);
  });
  it("does not trim spaces from the original password", () => {
    expect(passwordPolicy(" green hills river ").valid).toBe(true);
  });
});
