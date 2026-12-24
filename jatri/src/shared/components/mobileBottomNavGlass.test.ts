import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./mobile-bottom-nav.module.css", import.meta.url), "utf8");
const palette = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
const rgb = (hex: string) => [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
const luminance = (channels: number[]) => channels.reduce((sum, channel, index) => {
  const v = channel / 255;
  return sum + [0.2126, 0.7152, 0.0722][index] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
}, 0);
const contrast = (a: number[], b: number[]) => {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi + 0.05) / (lo + 0.05);
};

describe("mobile navigation glass", () => {
  it("preserves visible underlying content and worst-case primary-label contrast", () => {
    const fills = [...css.matchAll(/--glass-fill:\s*rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/g)]
      .map(match => ({ rgb: match.slice(1, 4).map(Number), alpha: Number(match[4]) }));
    expect(fills).toHaveLength(2);
    expect(fills[0].alpha).toBeLessThanOrEqual(0.6);
    expect(fills[1].alpha).toBeLessThanOrEqual(0.75);
    const midnight = rgb(palette.match(/--midnight:\s*#([\da-f]{6})/i)![1]);
    const ice = rgb(palette.match(/--ice:\s*#([\da-f]{6})/i)![1]);
    const lightWorst = fills[0].rgb.map(v => v * fills[0].alpha);
    const darkWorst = fills[1].rgb.map(v => v * fills[1].alpha + 255 * (1 - fills[1].alpha));
    expect(contrast(midnight, lightWorst)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ice, darkWorst)).toBeGreaterThanOrEqual(4.5);
  });

  it("moves one full-cell indicator with a 4–5px inset, only by transform", () => {
    expect(css).toContain("width: calc(100% / var(--tab-count) - 10px)");
    expect(css).toContain("left: 5px");
    expect(css).toContain("top: 24px");
    expect(css).toContain("bottom: 5px");
    expect(css).toContain("transition: transform 170ms");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain(".selection, .icon, .mainAction { transition: none; }");
  });
  it("centers the central icon and label as a single circular group", () => {
    expect(css).toContain("width: clamp(60px, calc(100% - 6px), 70px)");
    expect(css).toContain("aspect-ratio: 1");
    expect(css).toContain(".mainAction .label");
    expect(css).toContain("justify-content: center");
  });
  it("uses real backdrop filtering and preserves opaque accessibility fallbacks", () => {
    expect(css).toContain("backdrop-filter: blur(14px) saturate(135%)");
    expect(css).toContain("-webkit-backdrop-filter: blur(14px) saturate(135%)");
    expect(css).toContain("background-color: var(--glass-fill)");
    expect(css).toContain("prefers-reduced-transparency: reduce");
    expect(css).toContain("forced-colors: active");
    expect(css).toContain("backdrop-filter: none");
    expect(css).toContain("background-color: var(--surface-raised)");
  });
});
