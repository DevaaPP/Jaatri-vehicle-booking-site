// Local Chromium coverage with synthetic route and account data. No external requests.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { encode } from "next-auth/jwt";

const deps = createRequire(resolve(process.env.AUDIT_DEPS || "/tmp/jaatri-realtime", "package.json"));
const { chromium } = deps("playwright-core");
const origin = "http://127.0.0.1:" + (process.env.AUDIT_PORT || "3974");
const route = new URLSearchParams({
  pickup: "Fixture Market", drop: "Fixture Station",
  pickupLat: "26.155", pickupLng: "91.735", dropLat: "26.165", dropLng: "91.745",
});
const tile = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const user = { id: "fixture-rider", _id: "fixture-rider", role: "user", name: "Test Rider", isMobileVerified: true };

const browser = await chromium.launch({
  executablePath: process.env.AUDIT_CHROMIUM,
  args: ["--no-sandbox", "--no-proxy-server", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--in-process-gpu"],
});
try {
  for (const [width, colorScheme, reducedMotion] of [[360, "dark", "reduce"], [390, "light", "no-preference"], [1280, "dark", "no-preference"]]) {
    const mobile = width < 600;
    const context = await browser.newContext({
      viewport: { width, height: 820 }, colorScheme, reducedMotion,
      isMobile: mobile, hasTouch: mobile, serviceWorkers: "block",
    });
    try {
      await context.addInitScript(() => localStorage.setItem("ridenow_cookie_consent_v1", "{}"));
      const salt = "authjs.session-token";
      await context.addCookies([{ name: salt, url: origin, value: await encode({
        salt, secret: "local-fixture-only", token: { ...user, lastRoleCheck: Date.now() },
      }) }]);
      await context.routeWebSocket(/.*/, socket => socket.close());
      await context.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.hostname === "tile.openstreetmap.org") {
          return route.fulfill({ body: tile, contentType: "image/png", headers: { "access-control-allow-origin": "*" } });
        }
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith("/api/")) return route.continue();
        if (url.pathname === "/api/auth/session") return route.fulfill({ json: { user } });
        if (url.pathname === "/api/me") return route.fulfill({ json: { ...user, user } });
        if (url.pathname === "/api/user/family") return route.fulfill({ json: { success: true, family: null } });
        if (url.pathname === "/api/places") return route.fulfill({ json: { results: [{ formatted_address: "Fixture pin" }] } });
        return route.fulfill({ json: { success: false } });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      page.setDefaultNavigationTimeout(60_000);
      page.on("pageerror", e => console.error("[page error]", e.message));
      await page.goto(origin + "/book", { waitUntil: "domcontentloaded" });
      if (process.env.AUDIT_OUT) {
        try {
          await page.getByRole("button", { name: "Pin Pickup" }).first().waitFor({ timeout: 30_000 });
        } catch {
          await page.screenshot({ path: `${process.env.AUDIT_OUT}/pin-debug-${width}.png` });
          console.error(await page.locator("body").innerText());
          console.error("WebGL2", await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
          throw new Error("Map pin controls did not render");
        }
      }
      const pins = page.getByRole("group", { name: "Choose which point to pin" });
      const pickup = pins.getByRole("button", { name: "Pin Pickup" });
      const drop = pins.getByRole("button", { name: "Pin Drop" });
      await pickup.click();
      await pickup.and(pins.getByRole("button", { pressed: true })).waitFor();
      assert.equal(await pickup.locator("[data-selection-pill]").count(), 1);
      await drop.focus();
      await drop.press("Enter");
      await drop.and(pins.getByRole("button", { pressed: true })).waitFor();
      assert.equal(await drop.locator("[data-selection-pill]").count(), 1);
      assert.equal(await drop.evaluate(el => document.activeElement === el), true, "keyboard focus stays on an in-panel switch");
      await page.getByRole("button", { name: "Cancel pin selection" }).click();
      await pickup.and(pins.getByRole("button", { pressed: false })).waitFor();

      await page.goto(origin + "/book?" + route, { waitUntil: "domcontentloaded" });
      const chooser = page.getByRole("region", { name: "Choose a trip" });
      await chooser.waitFor();
      await page.locator("canvas.maplibregl-canvas").first().waitFor();
      assert.equal(await page.locator("canvas.maplibregl-canvas").count(), 1, "only the map for the current breakpoint is mounted");
      const selected = chooser.getByRole("radio", { checked: true });
      const previous = await selected.getAttribute("value");
      assert.equal(await chooser.locator("[data-selection-pill]").count(), 1);
      assert.equal(await chooser.locator("fieldset").evaluate(el => getComputedStyle(el).isolation), "isolate");
      assert.equal(await selected.locator("..").evaluate(el => getComputedStyle(el).isolation), "auto");
      await selected.focus();
      await chooser.evaluate(el => {
        const samples = [];
        window.vehiclePillSamples = samples;
        const start = performance.now();
        const sample = () => {
          const pill = el.querySelector("[data-selection-pill]");
          if (pill) samples.push(getComputedStyle(pill).transform);
          if (performance.now() - start < 500) requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction((prev) => document.querySelector('input[data-trip-vehicle]:checked')?.value !== prev, previous);
      assert.notEqual(await selected.getAttribute("value"), previous);
      const pill = selected.locator("..").locator("[data-selection-pill]");
      await pill.waitFor();
      assert.equal(await pill.getAttribute("aria-hidden"), "true");
      assert.equal(await chooser.locator("[data-selection-pill]").count(), 1);
      await page.waitForTimeout(530);
      const glide = await page.evaluate(() => window.vehiclePillSamples.some(transform => transform !== "none" && transform !== "matrix(1, 0, 0, 1, 0, 0)"));
      assert.equal(glide, reducedMotion !== "reduce", "pill translates only when motion is allowed");
      if (mobile) {
        const next = chooser.getByRole("radio", { checked: false }).first();
        const value = await next.getAttribute("value");
        await next.locator("..").tap();
        assert.equal(await selected.getAttribute("value"), value, "tapping the row selects its native radio");
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      if (process.env.AUDIT_OUT) {
        await page.waitForFunction(() => [...document.querySelectorAll("input[data-trip-vehicle]:checked")].every(el => {
          const pill = el.parentElement?.querySelector("[data-selection-pill]");
          return !pill || getComputedStyle(pill).transform === "none";
        }));
        await page.screenshot({ path: `${process.env.AUDIT_OUT}/book-glide-${width}.png` });
      }
      console.log(`${width}px ${colorScheme}/${reducedMotion}: map pin switching and focus, native ride radio, ${glide ? "animated glide" : "static highlight"}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
