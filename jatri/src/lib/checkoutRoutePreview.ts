type Point = [number, number];
const validPoint = (value: unknown): value is Point => Array.isArray(value) && value.length === 2
  && typeof value[0] === "number" && Number.isFinite(value[0]) && Math.abs(value[0]) <= 180
  && typeof value[1] === "number" && Number.isFinite(value[1]) && Math.abs(value[1]) <= 90;

const latLng = (location: unknown): Point | null => {
  const point = (location as { coordinates?: unknown } | null)?.coordinates;
  return validPoint(point) ? [point[1], point[0]] : null;
};

export function bookingRouteSnapshot(booking: {
  pickupLocation?: unknown; dropLocation?: unknown; stops?: unknown;
  routeCoordinates?: unknown; routeDistanceKm?: unknown; tripDurationMinutes?: unknown;
}, approximate?: boolean) {
  const pickupCoords = latLng(booking.pickupLocation);
  const dropCoords = latLng(booking.dropLocation);
  const stops = Array.isArray(booking.stops) ? booking.stops.flatMap((stop, index) => {
    const coords = latLng(stop?.location);
    return coords && typeof stop?.address === "string"
      ? [{ address: stop.address, order: typeof stop.order === "number" ? stop.order : index + 1, lat: coords[0], lng: coords[1] }]
      : [];
  }) : [];
  const coordinates = Array.isArray(booking.routeCoordinates) && booking.routeCoordinates.length >= 2 &&
    booking.routeCoordinates.every(validPoint) ? booking.routeCoordinates as Point[] : undefined;
  const route = coordinates ? {
    coordinates,
    distanceKm: typeof booking.routeDistanceKm === "number" ? booking.routeDistanceKm : 0,
    durationMinutes: typeof booking.tripDurationMinutes === "number" ? booking.tripDurationMinutes : 0,
    approximate: approximate ?? true,
  } : undefined;
  return { pickupCoords, dropCoords, stops, route };
}
