import { afterEach, describe, expect, it, vi } from "vitest";
import { findPickupLocation, PICKUP_LOCATION_BUDGET_MS } from "./pickupGeolocation";

function position(accuracy: number): GeolocationPosition {
  return {
    timestamp: 0,
    coords: { latitude: 26.15, longitude: 91.76, accuracy, altitude: null, altitudeAccuracy: null, heading: null, speed: null },
  } as GeolocationPosition;
}

function fixture() {
  const controller = new AbortController();
  const callbacks: { success: PositionCallback; failure?: PositionErrorCallback | null; options?: PositionOptions }[] = [];
  const geolocation = { getCurrentPosition: vi.fn((success, failure, options) => callbacks.push({ success, failure, options })) };
  const result = findPickupLocation(geolocation, controller.signal);
  const fail = (index: number, code: number) => callbacks[index].failure?.({ code } as GeolocationPositionError);
  return { result, callbacks, fail, controller };
}

afterEach(() => vi.useRealTimers());

describe("booking pickup geolocation", () => {
  it("accepts an accurate fast fix without waiting for high accuracy", async () => {
    const { result, callbacks } = fixture();
    expect(callbacks[0].options).toEqual({ enableHighAccuracy: false, timeout: 2500, maximumAge: 15000 });
    callbacks[0].success(position(30));
    expect(await result).toEqual({ kind: "accurate", position: position(30) });
    expect(callbacks).toHaveLength(1);
  });
  it("refines a coarse fix instead of booking that point", async () => {
    const { result, callbacks } = fixture();
    callbacks[0].success(position(700));
    expect(callbacks[1].options).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 });
    callbacks[1].success(position(42));
    expect(await result).toEqual({ kind: "accurate", position: position(42) });
  });
  it("leaves an approximate result unconfirmed if precision is insufficient", async () => {
    const { result, callbacks } = fixture();
    callbacks[0].success(position(250));
    callbacks[1].success(position(700));
    expect(await result).toEqual({ kind: "approximate", position: position(250) });
  });
  it("does not retry a denied permission", async () => {
    const { result, callbacks, fail } = fixture();
    fail(0, 1);
    expect(await result).toEqual({ kind: "denied" });
    expect(callbacks).toHaveLength(1);
  });
  it("tries high accuracy if the first request times out", async () => {
    const { result, callbacks, fail } = fixture();
    fail(0, 3);
    callbacks[1].success(position(10));
    expect(await result).toMatchObject({ kind: "accurate" });
  });
  it("bounds the total wait even if the browser never calls back", async () => {
    vi.useFakeTimers();
    const { result, callbacks } = fixture();
    await vi.advanceTimersByTimeAsync(PICKUP_LOCATION_BUDGET_MS);
    callbacks[0].success(position(10));
    expect(await result).toEqual({ kind: "timeout" });
  });
  it("ignores a late GPS fix once the user picks a manual address", async () => {
    const { result, callbacks, controller } = fixture();
    controller.abort();
    callbacks[0].success(position(1));
    expect(await result).toEqual({ kind: "cancelled" });
    expect(callbacks).toHaveLength(1);
  });
});
