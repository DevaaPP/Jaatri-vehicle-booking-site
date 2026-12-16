import { expect, it } from "vitest";
import { correctedAssamPlaceQuery, matchesCorrectedPlaceQuery, rankPlaceSuggestions } from "../placeSearchRanking";

const place = (title: string, city = "Guwahati", postalCode = "") => ({
  title, subtitle: city, description: `${title}, ${city}`, locality: "", city, state: "Assam", postalCode,
});

it("puts exact and prefix matches first, allows transposition, and leaves unrelated ones in provider order", () => {
  const rows = [place("Paltan Bazaar"), place("Sci Museum"), place("Silchar"), place("Silchar Railway Station"), place("Zoo")];
  expect(rankPlaceSuggestions("Silchar", rows).map(row => row.title)).toEqual([
    "Silchar", "Silchar Railway Station", "Paltan Bazaar", "Sci Museum", "Zoo",
  ]);
  expect(rankPlaceSuggestions("Silhcar", rows).slice(0, 2).map(row => row.title)).toEqual([
    "Silchar", "Silchar Railway Station",
  ]);
  expect(rankPlaceSuggestions("Silch", rows)[0].title).toBe("Silchar");
});

it("normalizes canonical Unicode forms but does not fold distinct Assamese letters together", () => {
  const rows = [place("বেল"), place("ৰেল"), place("ৰেলৱে")];
  expect(rankPlaceSuggestions("ৰেল", rows).map(row => row.title)).toEqual(["ৰেল", "ৰেলৱে", "বেল"]);
  expect(correctedAssamPlaceQuery("Guwahait ৰেল")).toBeNull();
});

it("does not silently replace a house number, PIN code, or unmatched locality", () => {
  expect(rankPlaceSuggestions("12 River Road", [place("123 River Road"), place("12 River Road")])[0].title).toBe("12 River Road");
  expect(matchesCorrectedPlaceQuery("Silchar 788001", place("Silchar", "Silchar", "788002"))).toBe(false);
  expect(matchesCorrectedPlaceQuery("Silchar 788001", place("Silchar", "Silchar", "788001"))).toBe(true);
  expect(matchesCorrectedPlaceQuery("Silchar Airport", place("Silchar"))).toBe(false);
});

it("corrects one recognizable regional typo, not an unfinished word or multiple spellings", () => {
  expect(correctedAssamPlaceQuery("Guwahait airport")).toBe("guwahati airport");
  expect(correctedAssamPlaceQuery("Silhcar railway station")).toBe("silchar railway station");
  expect(correctedAssamPlaceQuery("Guwaha")).toBeNull();
  expect(correctedAssamPlaceQuery("Guwahait Silhcar")).toBeNull();
  expect(correctedAssamPlaceQuery("নলবাৰী")).toBeNull();
});
