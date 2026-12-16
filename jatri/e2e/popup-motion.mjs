// Loopback-only: exercise cookie preferences and sign-in without sending OTP or credentials.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const deps = process.env.AUDIT_DEPS ? createRequire(resolve(process.env.AUDIT_DEPS, "package.json")) : require;
const { chromium } = deps("playwright-core");
const origin = "http://127.0.0.1:" + (process.env.AUDIT_PORT || "3987");
const browser = await chromium.launch({
  executablePath: process.env.AUDIT_CHROMIUM,
  args: ["--no-sandbox", "--no-proxy-server", "--disable-gpu"],
});

const animation = (node, pseudo = null) => node.evaluate((el, name) => getComputedStyle(el, name).animationName, pseudo);
function assertMotion(name, reduced, expected) {
  if (reduced) assert.equal(name, "none");
  else assert.ok(name.includes(expected), `Expected ${expected}, got ${name}`);
}

try {
  for (const [width, height, colorScheme, reduced] of [
    [320, 568, "light", false],
    [390, 844, "dark", true],
    [1280, 800, "light", false],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height }, colorScheme,
      reducedMotion: reduced ? "reduce" : "no-preference", serviceWorkers: "block",
    });
    try {
      await context.addInitScript(() => sessionStorage.setItem("jaatri_splash_seen", "true"));
      await context.routeWebSocket(/.*/, (socket) => socket.close());
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === "/api/auth/session") return route.fulfill({ json: null });
        if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: { success: false } });
        return route.continue();
      });
      const page = await context.newPage();
      await page.goto(origin);
      const cookie = page.getByRole("region", { name: "Cookie preferences" });
      await cookie.waitFor();
      assertMotion(await animation(cookie), reduced || width >= 768, "preferences-reveal");
      const options = cookie.getByRole("button", { name: "Cookie options" });
      if (await options.isVisible()) {
        await options.press("Enter");
        const heading = cookie.getByRole("heading", { name: "Cookie preferences" });
        await page.waitForFunction(() => document.activeElement?.textContent === "Cookie preferences");
        assert.equal(await heading.evaluate((el) => el === document.activeElement), true);
      }
      await cookie.getByRole("button", { name: "Customize settings" }).press("Enter");
      const analytics = cookie.getByRole("checkbox", { name: "Performance and telemetry" });
      const marketing = cookie.getByRole("checkbox", { name: "Personalization and saved places" });
      assert.equal(await analytics.isChecked(), false);
      assert.equal(await marketing.isChecked(), false);
      const toggleTime = await analytics.evaluate((el) =>
        Number.parseFloat(getComputedStyle(el.nextElementSibling, "::after").transitionDuration));
      assert.equal(toggleTime > 0.05, !reduced);
      assert.equal(await analytics.evaluate((el) => getComputedStyle(el.nextElementSibling, "::after").transitionProperty),
        reduced ? "all" : "transform");
      await analytics.press("Space");
      assert.equal(await analytics.isChecked(), true);
      assert.equal(await marketing.isChecked(), false);
      await cookie.getByRole("button", { name: "Save choice" }).press("Enter");
      await cookie.waitFor({ state: "hidden" });
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("ridenow_cookie_consent_v1")).analytics), true);

      const trigger = page.getByRole("button", { name: /^sign in$/i }).first();
      await trigger.press("Enter");
      const popup = page.getByRole("dialog", { name: /^sign in$/i });
      await popup.waitFor();
      assertMotion(await animation(popup), reduced, "auth-panel-in");
      assertMotion(await animation(popup.locator(".."), "::before"), reduced, "auth-backdrop-in");
      await popup.getByRole("button", { name: "Login with Email & Password" }).press("Enter");
      const email = popup.getByRole("heading", { name: "Email Login" });
      await email.waitFor();
      assertMotion(await animation(email.locator("../..")), reduced, "auth-step-in");
      assert.equal(await popup.getByRole("textbox", { name: "Mobile number" }).count(), 0);
      const bounds = await popup.boundingBox();
      assert.ok(bounds.x >= 0 && bounds.width + bounds.x <= width);
      assert.ok(bounds.y >= 0 && bounds.height + bounds.y <= height);
      await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "dialog");
      await page.keyboard.press("Tab");
      assert.equal(await popup.getByRole("button", { name: "Close" }).evaluate((el) => document.activeElement === el), true);
      await page.keyboard.press("Shift+Tab");
      assert.equal(await popup.getByRole("link", { name: "Refund Terms" }).evaluate((el) => document.activeElement === el), true);
      await page.keyboard.press("Escape");
      await popup.waitFor({ state: "hidden" });
      assert.equal(await trigger.evaluate((el) => document.activeElement === el), true);
    } finally {
      await context.close();
    }
  }
  console.log("Verified cookie and sign-in motion, reduced motion, 320/390/1280px containment, independent cookie switches, modal keyboard loop, and Escape focus restoration.");
} finally {
  await browser.close();
}
