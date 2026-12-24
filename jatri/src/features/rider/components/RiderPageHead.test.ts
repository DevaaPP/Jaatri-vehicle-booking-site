import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import RiderPageHead from "./RiderPageHead";

describe("standalone rider pages", () => {
  it("the booking history header has no account, wallet, profile or settings navigation", () => {
    const html = renderToStaticMarkup(createElement(RiderPageHead, { title: "Your trips", description: "Trip history" }));
    expect(html).toContain("Your trips");
    for (const href of ["/account","/wallet","/profile","/settings"]) expect(html).not.toContain(`href="${href}"`);
  });
  it.each(["Profile","Wallet","Settings"])("%s is an independent page with a single Account hub link", (title) => {
    const html = renderToStaticMarkup(createElement(RiderPageHead, { title, accountContext: true }));
    expect(html).toContain('href="/account"');
    expect(html).toContain(title);
    for (const href of ["/bookings","/wallet","/profile","/settings"]) expect(html).not.toContain(`href="${href}"`);
  });
});
