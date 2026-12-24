import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import DriverSearchRadar from "./DriverSearchRadar";

vi.mock("next/dynamic", () => ({ default: () => () => createElement("div", { "data-fixture-map": true }) }));
const props = {
  pickup: "Fixture pickup", drop: "Fixture destination",
  pickupCoords: [26.18, 91.75] as [number, number],
  dropCoords: [26.19, 91.76] as [number, number],
  vehicle: "Jaatri Premier", fare: 142,
  onCancel: vi.fn(), bookingId: "fixture-booking", canCancel: true,
};
describe("focused ride search sheet", () => {
  it("renders map, search status, collapsible trip summary and clear cancel CTA without review controls", () => {
    const html = renderToStaticMarkup(createElement(DriverSearchRadar, { ...props, phase: "requested", countdown: 35 }));
    expect(html).toContain("Finding your driver");
    expect(html).toContain("Search in progress · 35s");
    expect(html).toContain("data-fixture-map");
    expect(html).toContain("Cancel ride request");
    expect(html).toContain("<details");
    expect(html).not.toContain("Edit route");
    expect(html).toContain("Trip &amp; fare details");
    expect(html).toContain("Fare breakdown");
    expect(html).not.toMatch(/<details[^>]*\sopen/);
  });
  it("does not claim a search or enable cancellation before server acknowledgement", () => {
    const html = renderToStaticMarkup(createElement(DriverSearchRadar, { ...props, phase: "submitting", bookingId: null, canCancel: false }));
    expect(html).toContain("Getting your ride ready");
    expect(html).not.toContain("Search in progress");
    expect(html).toMatch(/<button[^>]+disabled=""[^>]*>.*Cancel ride request/);
    expect(html).toContain("isn’t confirmed yet");
  });
});
