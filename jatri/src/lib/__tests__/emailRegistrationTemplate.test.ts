import { describe, expect, it } from "vitest";
import { emailRegistrationTemplate } from "@/lib/emailRegistrationTemplate";

describe("Jaatri transactional verification email", () => {
  it("has matching HTML and plain text, a single verification code, and security guidance", () => {
    const fixture = "123456";
    const { subject, html, text } = emailRegistrationTemplate(fixture);
    expect(subject).toBe("Jaatri | Verify your email");
    expect(subject).not.toContain(fixture);
    for (const part of [html, text]) {
      expect(part).toContain(fixture);
      expect(part).toContain("10 minutes");
      expect(part).toContain("Never share");
      expect(part).toContain("https://www.jaatri.in/privacy");
      expect(part).toContain("not a promotional email");
      expect(part).not.toContain("RideNow");
    }
    expect(html).toContain('lang="en"');
    expect(html).not.toMatch(/<img|<script|<iframe/);
  });
  it("rejects invalid code contents instead of inserting them into HTML", () => {
    expect(() => emailRegistrationTemplate("<img>")).toThrow();
  });
});
