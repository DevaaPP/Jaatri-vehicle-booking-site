// Local-only test. No push subscription or permission is sent to a real provider.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { encode } from "next-auth/jwt";

const require = createRequire(import.meta.url);
const deps = process.env.AUDIT_DEPS ? createRequire(resolve(process.env.AUDIT_DEPS, "package.json")) : require;
const { chromium } = deps("playwright-core");
const origin = "http://127.0.0.1:" + (process.env.AUDIT_PORT || "3516");
const user = { id: "fixture-rider", _id: "fixture-rider", name: "Test Rider", role: "user", isMobileVerified: true };
const browser = await chromium.launch({ executablePath: process.env.AUDIT_CHROMIUM, args: ["--no-sandbox", "--no-proxy-server", "--disable-gpu"] });

try {
  for (const [width, mode] of [[390, "dark"], [1280, "light"]]) {
    const context = await browser.newContext({
      viewport: { width, height: 830 }, colorScheme: mode, reducedMotion: "reduce", serviceWorkers: "block",
    });
    try {
      await context.addInitScript(() => {
        localStorage.setItem("ridenow_cookie_consent_v1", "{}");
        sessionStorage.setItem("jaatri_splash_seen", "true");
        window.permissionPrompts = 0;
        Object.defineProperty(Notification, "permission", { configurable: true, get: () => "default" });
        Notification.requestPermission = async () => {
          window.permissionPrompts++;
          return "denied";
        };
      });
      const salt = "authjs.session-token";
      await context.addCookies([{ name: salt, url: origin, value: await encode({
        salt, secret: "local-fixture-only", token: { ...user, lastRoleCheck: Date.now() },
      }) }]);
      await context.routeWebSocket(/.*/, socket => socket.close());
      await context.route("**/*", request => {
        const url = new URL(request.request().url());
        if (url.origin !== origin) return request.abort();
        if (url.pathname === "/api/auth/session") return request.fulfill({ json: { user } });
        if (url.pathname === "/api/me") return request.fulfill({ json: { ...user, user } });
        if (url.pathname.startsWith("/api/")) return request.fulfill({ json: { success: false } });
        return request.continue();
      });
      const page = await context.newPage();
      await page.goto(origin);
      const header = page.locator("header.jaatri-shell-header");
      const account = header.getByRole("button", { name: width < 768 ? "Open Profile Details" : "Account options", exact: true });
      await account.waitFor();
      assert.equal(await header.getByRole("button", { name: "Trip notifications", exact: true }).count(), 0);
      assert.equal(await page.evaluate(() => window.permissionPrompts), 0);
      await account.click();
      await page.getByRole("link", { name: "Trip notifications", exact: true }).click();
      await page.waitForURL(url => url.pathname === "/settings" && url.hash === "#trip-notifications");
      const alerts = page.getByRole("switch", { name: "Push alerts for trips", exact: true });
      await alerts.waitFor();
      assert.equal(await page.evaluate(() => window.permissionPrompts), 0);
      assert.equal(await alerts.getAttribute("aria-checked"), "false");
      const bounds = await alerts.boundingBox();
      assert.ok(bounds.width >= 44 && bounds.height >= 44);
      await alerts.click();
      await page.getByText("Allow notifications in your browser’s site settings to turn on alerts.").waitFor();
      assert.equal(await page.evaluate(() => window.permissionPrompts), 1);
      assert.equal(await alerts.getAttribute("aria-checked"), "false");
      assert.ok(await alerts.isDisabled());
      console.log(`${width}px ${mode}: header bell removed, labeled Settings switch requires a click, denial is recoverable.`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
