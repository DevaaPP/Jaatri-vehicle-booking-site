// Local-only mobile browser coverage; guest/auth and booking APIs are fixtures.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { encode } from "next-auth/jwt";

const deps = createRequire(resolve(process.env.AUDIT_DEPS || "/tmp/jaatri-realtime", "package.json"));
const { chromium } = deps("playwright-core");
const origin = "http://127.0.0.1:" + (process.env.AUDIT_PORT || "3972");
const route = new URLSearchParams({
  pickup: "Fixture Market", drop: "Fixture Station",
  pickupLat: "26.155", pickupLng: "91.735", dropLat: "26.165", dropLng: "91.745",
});
const user = { id: "rider", _id: "rider", role: "user", name: "Test Rider", isMobileVerified: true, mobileNumber: "9999911111" };
const browser = await chromium.launch({
  executablePath: process.env.AUDIT_CHROMIUM,
  args: ["--no-sandbox", "--no-proxy-server", "--disable-gpu"],
});
try {
  for (const [width, colorScheme, reducedMotion] of [[360, "dark", "reduce"], [390, "light", "no-preference"]]) {
    const context = await browser.newContext({
      viewport: { width, height: 780 }, colorScheme, reducedMotion,
      isMobile: true, hasTouch: true, serviceWorkers: "block",
    });
    await context.addInitScript(() => localStorage.setItem("ridenow_cookie_consent_v1", "{}"));
    const salt = "authjs.session-token";
    await context.addCookies([{ name: salt, url: origin, value: await encode({
      salt, secret: "local-fixture-only", token: { ...user, lastRoleCheck: Date.now() },
    }) }]);
    await context.routeWebSocket(/.*/, (socket) => socket.close());
    let releaseCheckout;
    const holdCheckout = new Promise((accept) => { releaseCheckout = accept; });
    const errors = [];
    await context.route("**/*", async (request) => {
      const url = new URL(request.request().url());
      if (url.origin !== origin) return request.abort();
      if (url.pathname === "/checkout") {
        await holdCheckout;
        return request.continue();
      }
      if (!url.pathname.startsWith("/api/")) return request.continue();
      if (url.pathname === "/api/auth/session") return request.fulfill({ json: { user } });
      if (url.pathname === "/api/me") return request.fulfill({ json: { ...user, user } });
      if (url.pathname === "/api/places") {
        if (url.searchParams.get("action") === "details") {
          return request.fulfill({ json: { status: "OK", result: {
            name: "New Fixture Market", formatted_address: "New Fixture Market, Guwahati",
            geometry: { location: { lat: 26.156, lng: 91.736 } },
            locality: "Fixture", city: "Guwahati", state: "Assam", postalCode: "781001",
            address_components: [{ types: ["country"], short_name: "IN" }],
          } } });
        }
        if (url.searchParams.get("action") === "autocomplete") {
          return request.fulfill({ json: { status: "OK", predictions: [{
            place_id: "fixture-new-market", title: "New Fixture Market", description: "New Fixture Market, Guwahati",
            lat: 26.156, lng: 91.736, locality: "Fixture", city: "Guwahati", state: "Assam", postalCode: "781001",
          }] } });
        }
        return request.fulfill({ json: { status: "ZERO_RESULTS" } });
      }
      if (url.pathname === "/api/user/family") return request.fulfill({ json: { success: true, family: null } });
      return request.fulfill({ json: { success: false } });
    });

    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await page.goto(origin + "/book?" + route);
      const chooser = page.getByRole("region", { name: "Choose a trip" });
      await chooser.waitFor();
      assert.equal(await chooser.getByRole("radio").count(), 4);
      const openMap = page.getByRole("button", { name: "Show more map" });
      const area = await openMap.boundingBox();
      assert.ok(area.width >= 44 && area.height >= 44);
      const detailsId = await openMap.getAttribute("aria-controls");
      const details = page.locator(`[id="${detailsId}"]`);
      await openMap.tap();
      await chooser.waitFor({ state: "hidden" });
      assert.equal(await details.count(), 1, "the sheet remains the same controlled element");
      const restoreSheet = page.getByRole("button", { name: "Show ride options" });
      assert.equal(await restoreSheet.getAttribute("aria-expanded"), "false");
      await restoreSheet.tap();
      await chooser.waitFor();
      assert.equal(await restoreSheet.count(), 0);
      await page.waitForFunction(() => {
        const sheet = document.querySelector('.booking-mobile-sheet');
        const hiddenIcon = document.querySelector('.booking-sheet-glyph[data-visible="false"]');
        return sheet?.getAnimations().length === 0 && hiddenIcon &&
          getComputedStyle(hiddenIcon).filter === "none" && getComputedStyle(hiddenIcon).opacity === "0";
      });
      const sheet = page.locator(".booking-mobile-sheet:visible");
      assert.ok(Math.abs((await sheet.boundingBox()).height - 780 * 0.88) < 1, "expanded sheet settles at 88dvh");

      const edit = page.getByRole("button", { name: "Edit route" });
      await edit.focus();
      await edit.press("Enter");
      const title = page.getByRole("heading", { name: "Edit pickup and destination" });
      await title.waitFor();
      assert.ok(await title.evaluate(el => document.activeElement === el));
      const address = page.getByRole("textbox", { name: "Pickup location" });
      const locate = await page.getByRole("button", { name: "Use current location" }).boundingBox();
      assert.ok(locate.width >= 44 && locate.height >= 44);
      await address.fill("New Fixture");
      await title.waitFor();
      assert.ok(await address.evaluate(el => document.activeElement === el), "typing stays in the route editor");
      assert.equal(await chooser.count(), 0, "incomplete route leads with address selection");
      await page.getByRole("button", { name: /New Fixture Market/ }).tap();
      await chooser.waitFor();
      assert.ok(await edit.evaluate(el => document.activeElement === el), "selection restores edit-trigger focus");
      assert.ok(await edit.locator("..").getByText("New Fixture Market", { exact: true }).isVisible());

      await chooser.getByRole("button", { name: "More ride options" }).tap();
      assert.equal(await chooser.getByRole("radio").count(), 7);
      const reveal = await chooser.locator(".booking-option-reveal").first().evaluate(el => getComputedStyle(el).animationName);
      assert.equal(reveal, reducedMotion === "reduce" ? "none" : "booking-option-reveal");
      await openMap.tap();
      await chooser.waitFor({ state: "hidden" });
      await restoreSheet.tap();
      await chooser.waitFor();
      assert.equal(await chooser.getByRole("radio").count(), 7, "collapsing the sheet does not reset choices");
      await chooser.getByRole("button", { name: "Fewer ride options" }).tap();
      const next = chooser.getByRole("radio").first();
      await next.focus();
      await page.keyboard.press("ArrowRight");
      const checked = chooser.getByRole("radio", { checked: true });
      assert.equal(await checked.count(), 1);
      const confirm = checked.locator("..").locator(".booking-choice-confirm");
      assert.equal(await confirm.count(), 1);
      assert.equal(await confirm.evaluate(el => getComputedStyle(el).animationName),
        reducedMotion === "reduce" ? "none" : "booking-choice-confirm");

      const button = page.getByRole("button", { name: /^Review Jaatri/ });
      await button.tap();
      const pending = page.getByRole("button", { name: /^Opening review/ });
      await pending.waitFor();
      assert.equal(await pending.isDisabled(), true);
      assert.equal(await pending.getAttribute("aria-busy"), "true");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      releaseCheckout();
      await page.waitForURL((url) => url.pathname === "/checkout");
      assert.deepEqual(errors, []);
      console.log(`${width}px ${colorScheme}/${reducedMotion}: stable sheet and editor, durable focus, touch sizes, motion, and immediate review feedback.`);
    } finally {
      releaseCheckout();
      await context.close();
    }
  }
} finally {
  await browser.close();
}
