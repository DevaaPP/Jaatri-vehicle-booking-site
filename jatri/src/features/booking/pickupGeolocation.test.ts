import { afterEach, describe, expect, it, vi } from "vitest";
import { findPickupLocation, PICKUP_LOCATION_BUDGET_MS, hasRestoredPickup, scheduleInitialPickup } from "./pickupGeolocation";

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

describe("initial booking pickup policy", () => {
  it("detects restored addresses and coordinate-only pins; permits genuinely empty pickups", () => {
    expect(hasRestoredPickup("Saved pickup", null, null)).toBe(true);
    expect(hasRestoredPickup("", 26.15, 91.76)).toBe(true);
    expect(hasRestoredPickup(null, 0, 0)).toBe(true);
    expect(hasRestoredPickup("Pickup Location", null, null)).toBe(false);
    expect(hasRestoredPickup("  ", null, null)).toBe(false);
    expect(hasRestoredPickup(null, NaN, 91.76)).toBe(false);
  });
  it("starts once after restoration, without requiring the location button", async () => {
    vi.useFakeTimers();
    const start = vi.fn();
    let attempted = false;
    const run = () => { if (!attempted) { attempted = true; start(); } };
    const cancel = scheduleInitialPickup(false, () => false, run);
    expect(start).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(start).toHaveBeenCalledTimes(1);
    cancel();
  });
  it("does not start for existing pickup text or pin", async () => {
    vi.useFakeTimers();
    const start = vi.fn();
    scheduleInitialPickup(true, () => false, start);
    await vi.runAllTimersAsync();
    expect(start).not.toHaveBeenCalled();
  });
  it("manual pickup entry before the scheduled attempt wins", async () => {
    vi.useFakeTimers();
    let edited = false;
    const start = vi.fn();
    scheduleInitialPickup(false, () => edited, start);
    edited = true;
    await vi.runAllTimersAsync();
    expect(start).not.toHaveBeenCalled();
  });
  it("cleanup cancels replayed or departed page before requesting location", async () => {
    vi.useFakeTimers();
    const start = vi.fn();
    scheduleInitialPickup(false, () => false, start)();
    scheduleInitialPickup(false, () => false, start);
    await vi.runAllTimersAsync();
    expect(start).toHaveBeenCalledTimes(1);
  });
});
