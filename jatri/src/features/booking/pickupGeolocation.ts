/** Ask for a quick recent fix first; only turn on high accuracy if it is needed. */
export const MAX_PICKUP_ACCURACY_METERS = 100;
export const PICKUP_LOCATION_BUDGET_MS = 8000;

type LocationFix =
  | { kind: "accurate"; position: GeolocationPosition }
  | { kind: "approximate"; position: GeolocationPosition }
  | { kind: "denied" | "unavailable" | "timeout" | "cancelled" };

export function findPickupLocation(
  geolocation: Pick<Geolocation, "getCurrentPosition">,
  signal: AbortSignal,
): Promise<LocationFix> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve({ kind: "cancelled" });
      return;
    }
    let done = false;
    let best: GeolocationPosition | undefined;
    let refining = false;
    const finish = (result: LocationFix) => {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      signal.removeEventListener("abort", cancel);
      resolve(result);
    };
    const settle = (kind: "timeout" | "unavailable") =>
      finish(best ? { kind: "approximate", position: best } : { kind });
    const cancel = () => finish({ kind: "cancelled" });
    const deadline = setTimeout(() => settle("timeout"), PICKUP_LOCATION_BUDGET_MS);
    signal.addEventListener("abort", cancel, { once: true });

    const attempt = (highAccuracy: boolean) => {
      try {
        geolocation.getCurrentPosition(
          (position) => {
            if (done || (refining && !highAccuracy)) return;
            const { accuracy, latitude, longitude } = position.coords;
            if (
              Number.isFinite(accuracy) && accuracy >= 0 &&
              Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
              Number.isFinite(longitude) && Math.abs(longitude) <= 180
            ) {
              if (accuracy <= MAX_PICKUP_ACCURACY_METERS) {
                finish({ kind: "accurate", position });
                return;
              }
              if (!best || accuracy < best.coords.accuracy) best = position;
            }
            if (highAccuracy) settle("unavailable");
            else refine();
          },
          (error) => {
            if (done || (refining && !highAccuracy)) return;
            if (error.code === 1) finish({ kind: "denied" });
            else if (highAccuracy) settle(error.code === 3 ? "timeout" : "unavailable");
            else refine();
          },
          highAccuracy
            ? { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
            : { enableHighAccuracy: false, timeout: 2500, maximumAge: 15000 },
        );
      } catch {
        settle("unavailable");
      }
    };
    const refine = () => {
      if (refining || done) return;
      refining = true;
      attempt(true);
    };
    attempt(false);
  });
}
