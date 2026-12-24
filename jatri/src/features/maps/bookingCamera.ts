/** A neutral service-region overview, never represented as a rider's location. */
export const INDIA_MAP_OVERVIEW = { center: [82.75, 21.75] as [number, number], zoom: 4.1 };
export type BookingPoint = [number, number]; // [latitude, longitude]

export function isBookingPoint(value: unknown): value is BookingPoint {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
    && Math.abs(value[0]) <= 90 && Math.abs(value[1]) <= 180;
}

/** Full routes are fitted by the route renderer. A single selected endpoint or
 * device location must focus the camera even when it arrives after mounting. */
export function bookingCameraTarget(pickup: unknown, drop: unknown, current: unknown, approximate = false) {
  const p = isBookingPoint(pickup) ? pickup : null;
  const d = isBookingPoint(drop) ? drop : null;
  const user = isBookingPoint(current) ? current : null;
  if (p && d) return null;
  const point = p ?? d ?? user;
  if (!point) return null;
  const zoom = !p && !d && approximate ? 13 : 16;
  return { center: [point[1], point[0]] as [number, number], zoom };
}
