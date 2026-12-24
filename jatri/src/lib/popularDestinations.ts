// Shared catalog for the Home preview and Explore destination discovery.
export const POPULAR_DESTINATIONS = [
  { id: "guwahati", name: "Guwahati", detail: "The city by the river", lat: 26.1445, lng: 91.7362 },
  { id: "shillong", name: "Shillong", detail: "A getaway in the hills", lat: 25.5788, lng: 91.8933 },
  { id: "kaziranga", name: "Kaziranga", detail: "A weekend in the wild", lat: 26.5775, lng: 93.1711 },
  { id: "majuli", name: "Majuli", detail: "Life on the river island", lat: 26.9602, lng: 94.1973 },
] as const;

export type PopularDestination = (typeof POPULAR_DESTINATIONS)[number];

export function destinationBookingHref(address: string, lat?: number, lng?: number) {
  const params = new URLSearchParams({ drop: address, category: "cars", fresh: "true" });
  if (lat !== undefined && lng !== undefined) {
    params.set("dropLat", String(lat));
    params.set("dropLng", String(lng));
  }
  return `/book?${params.toString()}`;
}

export function destinationPhoto(destination: PopularDestination) {
  return `/mobile-home/dest_${destination.id}.webp?v=photo-1`;
}

export function popularDestinationHref(destination: PopularDestination) {
  return destinationBookingHref(destination.name, destination.lat, destination.lng);
}
