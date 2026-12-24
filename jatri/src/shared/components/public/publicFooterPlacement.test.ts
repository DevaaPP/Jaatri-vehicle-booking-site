import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import BookingsPage from "@/app/bookings/page";
import { PublicPage } from "./PublicPage";

vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), redirect: vi.fn() }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("react-redux", () => ({ useSelector: () => ({ userData: null }) }));
vi.mock("@/shared/components/Nav", () => ({ default: () => null }));
vi.mock("@/shared/components/Footer", () => ({ default: () => createElement("footer", null, "Full site footer") }));
vi.mock("@/shared/components/PublicHome", () => ({ default: () => createElement("main", null, "Home content") }));
vi.mock("@/features/maps/components/GeoUpdater", () => ({ default: () => null }));
vi.mock("@/features/rides/components/ActiveRideBanner", () => ({ default: () => null }));
vi.mock("@/features/booking/components/TripDetailsModal", () => ({ default: () => null }));
vi.mock("@/features/booking/components/TripInvoiceModal", () => ({ default: () => null }));
vi.mock("@/features/auth/useSignInNavigation", () => ({ default: () => vi.fn() }));

describe("full site footer placement", () => {
  it("keeps the existing marketing footer on Home", async () => {
    const html = renderToStaticMarkup(await Home());
    expect(html).toContain("Home content");
    expect(html).toContain("<footer>Full site footer</footer>");
  });

  it("does not repeat the marketing footer on Explore, fleet and other public pages", () => {
    const html = renderToStaticMarkup(createElement(PublicPage, null, "Page content"));
    expect(html).toContain("Page content");
    expect(html).not.toContain("<footer");
  });

  it("does not repeat the marketing footer on Bookings", () => {
    const html = renderToStaticMarkup(createElement(BookingsPage));
    expect(html).toContain("Your trips");
    expect(html).not.toContain("<footer");
    expect(html).not.toContain("Full site footer");
  });
});
