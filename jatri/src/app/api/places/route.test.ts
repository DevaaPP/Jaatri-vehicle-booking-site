import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/redis", () => ({
  redisGet: vi.fn().mockResolvedValue(null),
  redisSet: vi.fn().mockResolvedValue(true),
  redisIncr: vi.fn().mockResolvedValue(1),
}));

import { redisIncr } from "@/lib/redis";
import { GET } from "./route";

const fetchMock = vi.fn();
const request = (params: Record<string, string>) => GET(new NextRequest("http://test/api/places?" + new URLSearchParams(params)));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("GEOAPIFY_API_KEY", "test-server-only-key");
  vi.mocked(redisIncr).mockResolvedValue(1);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("returns Assam predictions, forwards country and coarse bias, caches privately and decodes details without a second call", async () => {
  const valid = {
    name: "Guwahati Rail & Metro", formatted: "Guwahati Rail & Metro, 100% Assam", address_line2: "Paltan Bazaar, Assam",
    country_code: "in", country: "India", lat: 26.18, lon: 91.75, state: "Assam", postcode: "781001", city: "Guwahati",
  };
  fetchMock.mockResolvedValue(Response.json({ results: [valid, valid, { ...valid, lon: 800 }, { ...valid, country_code: "bd" }] }));
  const params = { input: "Guwahati ৰেল", country: "IN", lat: "26.1445", lng: "91.7362" };
  const [r, parallel] = await Promise.all([request(params), request(params)]);
  expect(r.headers.get("cache-control")).toBe("private, no-store");
  const data = await r.json();
  expect(data).toEqual(await parallel.json());
  expect(data.predictions).toHaveLength(1);
  expect(data.predictions[0]).toMatchObject({ title: valid.name, postalCode: "781001", lat: 26.18, lng: 91.75 });
  expect(JSON.stringify(data)).not.toContain("test-server-only-key");
  const url = new URL(fetchMock.mock.calls[0][0]);
  expect(url.origin + url.pathname).toBe("https://api.geoapify.com/v1/geocode/autocomplete");
  expect(url.searchParams.get("filter")).toBe("countrycode:in");
  expect(url.searchParams.get("bias")).toBe("proximity:91.74,26.14");
  const details = await (await request({ action: "details", placeId: data.predictions[0].place_id })).json();
  expect(details.result.formatted_address).toBe(valid.formatted);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("uses Geoapify reverse, returns display and geometry fields, and retains legacy encoded places", async () => {
  fetchMock.mockResolvedValue(Response.json({ results: [{ address_line1: "Paltan Bazaar", formatted: "Paltan Bazaar, Assam", country_code: "in", lat: 26.18, lon: 91.75 }] }));
  const r = await request({ action: "reverse", lat: "26.180013", lng: "91.750017" });
  expect((await r.json()).results[0]).toMatchObject({ formatted_address: "Paltan Bazaar, Assam", geometry: { location: { lat: 26.18, lng: 91.75 } } });
  expect(fetchMock.mock.calls[0][0].pathname).toBe("/v1/geocode/reverse");
  const old = await request({ placeId: "nom_26.18_91.75_in_Paltan%20Bazaar" });
  expect((await old.json()).result.formatted_address).toBe("Paltan Bazaar");
});

it("uses Photon only when no Geoapify key is configured", async () => {
  vi.stubEnv("GEOAPIFY_API_KEY", "");
  fetchMock.mockResolvedValue(Response.json({ features: [{ properties: { name: "Tezpur", countrycode: "IN" }, geometry: { coordinates: [92.78, 26.63] } }] }));
  expect((await (await request({ input: "Tezpur" })).json()).predictions[0].title).toBe("Tezpur");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0].hostname).toBe("photon.komoot.io");
});

it("returns 503 on provider rejection, recovers on retry and never spills to public Nominatim or Photon", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 429 })).mockResolvedValueOnce(Response.json({ results: [] }));
  const params = { input: "Rangia" };
  expect((await request(params)).status).toBe(503);
  expect((await request(params)).status).toBe(200);
  expect(fetchMock.mock.calls.map(x => x[0].hostname)).toEqual(["api.geoapify.com", "api.geoapify.com"]);
});

it("protects the daily budget and rejects malformed client input without calling the provider", async () => {
  vi.mocked(redisIncr).mockResolvedValue(2401);
  expect((await request({ input: "Nalbari" })).status).toBe(503);
  expect((await request({ action: "reverse", lat: "91", lng: "5" })).status).toBe(400);
  expect((await request({ placeId: "geo_26.18_91.75_in_%XX" })).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("fails closed if the shared budget is unavailable in production", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.mocked(redisIncr).mockResolvedValue(null);
  expect((await request({ input: "Silchar" })).status).toBe(503);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("ranks exact and fuzzy autocomplete matches without an extra provider call", async () => {
  const row = (name: string, lon: number) => ({ name, lon, lat: 26.08, country_code: "in" });
  fetchMock.mockImplementation(async () => Response.json({ results: [
    row("Regional Transport", 91.7), row("Guwahati Airport Terminal", 91.73), row("Guwahati Airport", 91.74),
  ] }));
  const result = await (await request({ input: "Guwahati Airport" })).json();
  expect(result.predictions.map((candidate: { title: string }) => candidate.title)).toEqual([
    "Guwahati Airport", "Guwahati Airport Terminal", "Regional Transport",
  ]);
  const typoResult = await (await request({ input: "Guwahait Airport" })).json();
  expect(typoResult.predictions[0].title).toBe("Guwahati Airport");
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("retries an empty typo once on the configured provider, sharing the corrected cache and preserving real pins", async () => {
  const valid = { name: "Silchar Airport", country_code: "in", lat: 24.9129, lon: 92.9768 };
  fetchMock.mockResolvedValueOnce(Response.json({ results: [] })).mockResolvedValueOnce(Response.json({ results: [
    { ...valid, name: "Silchar" }, valid,
  ] }));
  const params = { input: "Silhcar Airport", lat: "24.845234", lng: "92.785634" };
  const [first, second] = await Promise.all([request(params), request(params)]);
  const result = await first.json();
  expect(result).toEqual(await second.json());
  expect(result.predictions).toHaveLength(1);
  expect(result.predictions[0]).toMatchObject({ title: valid.name, lat: valid.lat, lng: valid.lon });
  expect(first.headers.get("cache-control")).toBe("private, no-store");
  expect(fetchMock.mock.calls.map(([url]) => [url.hostname, url.searchParams.get("text"), url.searchParams.get("bias")])).toEqual([
    ["api.geoapify.com", "Silhcar Airport", "proximity:92.79,24.85"],
    ["api.geoapify.com", "silchar Airport", "proximity:92.79,24.85"],
  ]);
  // Four increments = daily and burst accounting for each call.
  expect(vi.mocked(redisIncr).mock.calls.slice(-4).map(([key]) => key.split(":")[2])).toEqual([
    "requests", "second", "requests", "second",
  ]);
  const exact = await request({ ...params, input: "Silchar Airport" });
  expect((await exact.json()).predictions[0].title).toBe(valid.name);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("does not retry if the provider is unavailable or the shared quota blocks a correction", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 429 })).mockResolvedValueOnce(Response.json({ results: [] }));
  expect((await request({ input: "Kazirnaga jeep" })).status).toBe(503);
  vi.mocked(redisIncr).mockResolvedValueOnce(2400).mockResolvedValueOnce(1).mockResolvedValueOnce(2401);
  expect(await (await request({ input: "Kazirnaga jeep" })).json()).toEqual({ predictions: [], status: "OK" });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("does not rewrite mixed Assamese text or autocomplete results when forward-geocoding", async () => {
  fetchMock.mockResolvedValue(Response.json({ results: [] }));
  await request({ input: "Guwahait ৰেলৱে" });
  await request({ action: "geocode", input: "Jorhatt" });
  expect(fetchMock.mock.calls.map(([url]) => [url.pathname, url.searchParams.get("text")])).toEqual([
    ["/v1/geocode/autocomplete", "Guwahait ৰেলৱে"], ["/v1/geocode/search", "Jorhatt"],
  ]);
});

it("keeps automatic address resolution in provider order and does not retry a typo", async () => {
  const row = (name: string, lon: number) => ({ name, lon, lat: 26.08, country_code: "in" });
  fetchMock.mockResolvedValueOnce(Response.json({ results: [
    row("Dibrugarh Railway Station", 94.9), row("Dibrugarh", 94.95),
  ] })).mockResolvedValueOnce(Response.json({ results: [] }));
  const exact = await request({ input: "Dibrugarh", strict: "1" });
  expect((await exact.json()).predictions[0].title).toBe("Dibrugarh Railway Station");
  const typo = await request({ input: "Dibrugarhh", strict: "1" });
  expect((await typo.json()).predictions).toEqual([]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
