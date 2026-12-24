import { describe, expect, it } from "vitest";
import { bookingCameraTarget, INDIA_MAP_OVERVIEW } from "./bookingCamera";

describe("booking camera target", () => {
  it("has a neutral country overview only when there is no valid point", () => {
    expect(bookingCameraTarget(null, null, null)).toBeNull();
    expect(INDIA_MAP_OVERVIEW.zoom).toBeLessThan(6);
  });
  it("centers the late device fix and the selected pickup without reversing latitude and longitude", () => {
    expect(bookingCameraTarget(null, null, [26.63, 92.8])).toEqual({ center: [92.8, 26.63], zoom: 16 });
    expect(bookingCameraTarget([26.63, 92.8], null, [25, 90])).toEqual({ center: [92.8, 26.63], zoom: 16 });
  });
  it("uses a broader view for an approximate device fix without choosing it as a pickup", () => {
    expect(bookingCameraTarget(null, null, [26.63, 92.8], true)).toEqual({center:[92.8,26.63], zoom:13});
  });
  it("preserves full route fit and rejects invalid coordinates", () => {
    expect(bookingCameraTarget([26.63,92.8],[26.64,92.81],[26.65,92.82])).toBeNull();
    expect(bookingCameraTarget([200,0],null,[NaN,92])).toBeNull();
    expect(bookingCameraTarget([0,0],null,null)).toEqual({center:[0,0],zoom:16});
  });
});
