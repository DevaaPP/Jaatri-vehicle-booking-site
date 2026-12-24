import { describe, expect, it } from "vitest";
import { bookingRouteSnapshot } from "../checkoutRoutePreview";

describe("committed search route", () => {
  it("uses the persisted ride, not a previous checkout draft, and converts GeoJSON coordinates", () => {
    const ride = {
      pickupLocation: { coordinates: [91.75, 26.18] },
      dropLocation: { coordinates: [91.76, 26.19] },
      stops: [{ address: "Synthetic stop", location: { coordinates: [91.754, 26.185] }, order: 1 }],
      routeCoordinates: [[91.75, 26.18], [91.754, 26.185], [91.76, 26.19]],
      routeDistanceKm: 3.1, tripDurationMinutes: 8,
    };
    expect(bookingRouteSnapshot(ride, false)).toEqual({
      pickupCoords: [26.18, 91.75],
      dropCoords: [26.19, 91.76],
      stops: [{ address: "Synthetic stop", order: 1, lat: 26.185, lng: 91.754 }],
      route: { coordinates: ride.routeCoordinates, distanceKm: 3.1, durationMinutes: 8, approximate: false },
    });
  });
  it("does not substitute an unrelated map when a legacy booking lacks valid coordinates", () => {
    expect(bookingRouteSnapshot({pickupLocation: {coordinates: [999, 0]}, routeCoordinates: [[1,2],[NaN, 4]]})).toEqual({
      pickupCoords: null, dropCoords: null, stops: [], route: undefined,
    });
  });
});
