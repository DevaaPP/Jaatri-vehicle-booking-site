export type DeviceFix = { timestamp: number; coords: { latitude: number; longitude: number } };
export function isRecentDriverFix(fix: DeviceFix, now = Date.now()): boolean {
  const { latitude, longitude } = fix.coords;
  return Number.isFinite(latitude) && Number.isFinite(longitude) &&
    latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180 &&
    Number.isFinite(fix.timestamp) && fix.timestamp <= now && now - fix.timestamp <= 30_000;
}
/** A location-only payload cannot accidentally re-enable duty after a delayed write. */
export function driverLocationPatch(fix: DeviceFix, online: boolean, changingDuty: boolean, now = Date.now()) {
  if (!online || changingDuty || !isRecentDriverFix(fix, now)) return null;
  return { latitude: fix.coords.latitude, longitude: fix.coords.longitude };
}
