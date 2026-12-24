import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import ExplorePage from "@/app/explore/page";
import MobileHome from "./MobileHome";
import PopularDestinationCards from "./PopularDestinationCards";
import { POPULAR_DESTINATIONS, destinationBookingHref, destinationPhoto, popularDestinationHref } from "@/lib/popularDestinations";
import as from "@/lib/i18n/dictionaries/as.json";
import en from "@/lib/i18n/dictionaries/en.json";
import hi from "@/lib/i18n/dictionaries/hi.json";
import bn from "@/lib/i18n/dictionaries/bn.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("react-redux", () => ({ useSelector: () => null }));
vi.mock("@/shared/components/Nav", () => ({ default: () => null }));

const htmlHref = (href: string) => href.replaceAll("&", "&amp;");

describe("popular destinations across Home and Explore", () => {
  it("keeps the same four illustrated booking links with canonical coordinates", () => {
    expect(POPULAR_DESTINATIONS.map(({ id }) => id)).toEqual(["guwahati", "shillong", "kaziranga", "majuli"]);
    const html = renderToStaticMarkup(createElement(PopularDestinationCards));
    for (const destination of POPULAR_DESTINATIONS) {
      const href = popularDestinationHref(destination);
      const url = new URL(href, "https://jaatri.in");
      expect(url.pathname).toBe("/book");
      expect(Object.fromEntries(url.searchParams)).toEqual({
        drop: destination.name,
        category: "cars",
        fresh: "true",
        dropLat: String(destination.lat),
        dropLng: String(destination.lng),
      });
      expect(existsSync(resolve("public", destinationPhoto(destination).split("?")[0].slice(1)))).toBe(true);
      expect(html).toContain(htmlHref(href));
      expect(html).toContain(`dest_${destination.id}.webp`);
      expect(html).toContain(destination.name);
      expect(html).toContain(destination.detail);
    }
    expect(destinationBookingHref("My saved place")).toBe("/book?drop=My+saved+place&category=cars&fresh=true");
  });

  it("renders the same cards in Home and Explore before the Explore ride options", () => {
    const home = renderToStaticMarkup(createElement(MobileHome));
    const explore = renderToStaticMarkup(createElement(ExplorePage));
    expect(explore).toContain('id="explore-popular-destinations"');
    expect(explore).toContain('id="explore-ride-options"');
    for (const destination of POPULAR_DESTINATIONS) {
      const href = htmlHref(popularDestinationHref(destination));
      expect(home).toContain(href);
      expect(explore).toContain(href);
      expect(explore.indexOf(href)).toBeLessThan(explore.indexOf('id="explore-ride-options"'));
    }
    expect(explore).toContain("Find rides");
    expect(explore).toContain("Plan a weekend ride");
  });

  it("includes complete translated Explore keys and interpolation tokens in all four languages", () => {
    const expected = Object.keys(en.exploreDestinations).sort();
    for (const dictionary of [en, as, hi, bn]) {
      expect(Object.keys(dictionary.exploreDestinations).sort()).toEqual(expected);
      for (const value of Object.values(dictionary.exploreDestinations)) {
        expect(typeof value).toBe("string");
        expect(value.trim().length).toBeGreaterThan(0);
      }
      expect(dictionary.exploreDestinations.suggestionOne).toContain("{count}");
      expect(dictionary.exploreDestinations.suggestionMany).toContain("{count}");
    }
  });
});
