import { describe, expect, it, vi } from 'vitest';

import { Colors, ContrastColors, RarityScale, type ThemeColors } from '@/constants/theme';
import { canvasColor } from '@/lib/wide-color';

vi.mock('react-native', () => ({ Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios } }));

type Rgb = [number, number, number];

/** A token over the opaque surface it sits on, 0..1. */
function flat(color: string, under?: string): Rgb {
  const rgba = /^rgba\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\)$/.exec(color);
  if (rgba) {
    const below = flat(under!);
    const alpha = Number(rgba[4]);
    return below.map((c, i) => (Number(rgba[i + 1]) / 255) * alpha + c * (1 - alpha)) as Rgb;
  }
  const n = parseInt(color.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** How much each channel adds to luminance: Android reads the numbers as sRGB, iOS as Display P3. */
const LUMA = { srgb: [0.2126, 0.7152, 0.0722], p3: [0.229, 0.6917, 0.0793] } as const;

function contrast(ink: string, ground: string, space: keyof typeof LUMA, under?: string): number {
  const [red, green, blue] = LUMA[space];
  const luminance = ([r, g, b]: Rgb) => linear(r) * red + linear(g) * green + linear(b) * blue;
  const a = luminance(flat(ink, ground));
  const b = luminance(flat(ground, under));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const SURFACES = ['background', 'backgroundGrouped', 'card', 'secondary', 'muted', 'accent'] as const;
const INKS = ['foreground', 'mutedForeground', 'tint', 'destructive'] as const;
const LABELS = [
  ['primaryForeground', 'primary'],
  ['badgeForeground', 'primary'],
  ['primaryForeground', 'destructiveFill'],
  ['badgeForeground', 'destructiveFill'],
  ['secondaryForeground', 'secondary'],
] as const;

describe.each(['light', 'dark'] as const)('%s', (scheme) => {
  describe.each(['srgb', 'p3'] as const)('read as %s', (space) => {
    const everyday: ThemeColors = Colors[scheme];
    const stepped = ContrastColors[scheme];

    it('every ink reads on every surface', () => {
      for (const ink of INKS)
        for (const surface of SURFACES)
          expect(contrast(everyday[ink], everyday[surface], space), `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    });

    it('every label reads on its fill', () => {
      for (const [ink, fill] of LABELS)
        expect(contrast(everyday[ink], everyday[fill], space), `${ink} on ${fill}`).toBeGreaterThanOrEqual(4.5);
    });

    it('every rarity number reads on its chip', () => {
      for (const [level, chip] of Object.entries(RarityScale[scheme])) {
        const ground = `#${flat(chip.background, everyday.card).map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`;
        expect(contrast(chip.foreground, ground, space), `rarity ${level}`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('more contrast is AAA for reading and never less than the everyday palette', () => {
      for (const surface of ['background', 'backgroundGrouped', 'card'] as const)
        for (const ink of [...INKS, 'border'] as const) {
          const now = contrast(stepped[ink], stepped[surface], space);
          expect(now, `${ink} on ${surface}`).toBeGreaterThanOrEqual(ink === 'border' ? 2.8 : 7);
          expect(now, `${ink} on ${surface}`).toBeGreaterThanOrEqual(contrast(everyday[ink], everyday[surface], space));
        }
    });
  });
});

it('gives a painter that reads sRGB the color iOS draws in Display P3', () => {
  // Neutral numbers mean the same in both spaces; the green moves.
  expect(canvasColor('#FFFFFF').toLowerCase()).toBe('#ffffff');
  expect(canvasColor(Colors.light.tint)).not.toBe(Colors.light.tint);
});

it('launches on the ground of the first screen, so nothing flashes behind the emblem', async () => {
  const app = await vi.importActual<{ expo: { plugins: [string, unknown][] } }>('../../app.json');
  const splash = app.expo.plugins.find(([name]) => name === 'expo-splash-screen')?.[1];
  expect(splash).toMatchObject({
    backgroundColor: Colors.light.backgroundGrouped,
    dark: { backgroundColor: Colors.dark.backgroundGrouped },
  });
});
