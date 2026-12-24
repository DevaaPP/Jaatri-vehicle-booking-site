import { describe, expect, it } from "vitest";
import en from "./dictionaries/en.json";
import as from "./dictionaries/as.json";
import hi from "./dictionaries/hi.json";
import bn from "./dictionaries/bn.json";

describe("recent account, driver, authentication and help UI locales", () => {
  const namespaces = ["accountHub", "authFlow", "driverHome", "profileScreen", "settingsScreen", "helpCentre", "rideSearch", "fareDetails", "cancellationReceipt", "mapControls", "exploreDestinations"] as const;
  const placeholders = (value: string) => [...value.matchAll(/\{([a-z]+)\}/gi)].map(match => match[1]).sort();
  it.each([["as", as], ["hi", hi], ["bn", bn]] as const)("contains translated strings for every recent UI key (%s)", (_language, dict) => {
    for (const namespace of namespaces) {
      const source = en[namespace] as Record<string, string>;
      const target = dict[namespace] as Record<string, string>;
      expect(Object.keys(target).sort()).toEqual(Object.keys(source).sort());
      for (const key of Object.keys(source)) {
        expect(target[key]).toBeTruthy();
        expect(placeholders(target[key])).toEqual(placeholders(source[key]));
      }
    }
    for (const key of ["home", "explore", "book", "bookings", "account", "dashboard", "requests", "activeRide", "wallet", "opening"] as const) {
      expect(dict.nav[key]).toBeTruthy();
      expect(dict.nav[key]).not.toEqual(en.nav[key]);
    }
  });
});
