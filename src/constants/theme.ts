/**
 * Semantic color tokens for the native app: Markaryd green on neutrals with a trace of
 * spruce, the club site's own (`../mafk-web/src/styles/global.css`; change a shared one in
 * both). Color is reserved for action and status; surface hierarchy comes from subtle fill
 * shifts, faint borders, and scoped elevation. `theme.test.ts` holds the contrasts.
 *
 * Android draws these numbers as sRGB. iOS draws them in Display P3
 * (`plugins/with-display-p3.js`), where the green and the reds are richer and the neutrals
 * the same.
 *
 * The legacy keys (`text`, `textSecondary`, `backgroundElement`,
 * `backgroundSelected`) are retained as aliases so the ported component APIs keep
 * working.
 */

import { Platform } from 'react-native';

export const Colors = {
  light: {
    background: '#FFFFFF',
    backgroundGrouped: '#F3F6F5',
    /** Bläck, the site's ink. */
    foreground: '#17201D',
    card: '#FFFFFF',
    cardForeground: '#17201D',
    /** Markaryd-grön — the brand primary (web `--primary` oklch(0.52 0.13 152)). */
    primary: '#137D41',
    primaryForeground: '#FFFFFF',
    /** Is, the site's pale surface. */
    secondary: '#EEF3F1',
    secondaryForeground: '#17201D',
    muted: '#EEF3F1',
    /** Blyerts: 6.6:1 on white, 5.9:1 on Is. */
    mutedForeground: '#53605B',
    accent: '#EEF3F1',
    accentForeground: '#17201D',
    destructive: '#D8000F',
    /** Red as a FILL under a white label. */
    destructiveFill: '#D8000F',
    border: '#DDE5E1',
    /** Focus / active accent. The web uses the green primary as its focus ring. */
    tint: '#137D41',
    /** Switch thumb fill — high-contrast disc against tinted/untinted tracks. */
    switchThumb: '#FFFFFF',
    /** Foreground for colored badges/avatars — always light so the glyph reads on
     *  a saturated accent fill in both themes. */
    badgeForeground: '#FFFFFF',
    // --- Legacy aliases (do not remove without updating consumers) ---
    text: '#17201D',
    textSecondary: '#53605B',
    backgroundElement: '#EEF3F1',
    backgroundSelected: '#EEF3F1',
  },
  dark: {
    background: '#080B09',
    backgroundGrouped: '#080B09',
    foreground: '#FAFAFA',
    card: '#151816',
    cardForeground: '#FAFAFA',
    /** Markaryd-grön as a FILL: deep enough for a white label (4.7:1). As text, a dot or an icon
     *  on a dark surface the green is `tint`. */
    primary: '#0B8644',
    primaryForeground: '#FFFFFF',
    secondary: '#232724',
    secondaryForeground: '#FAFAFA',
    muted: '#232724',
    mutedForeground: '#9AA49D',
    accent: '#232724',
    accentForeground: '#FAFAFA',
    /** The red that is read: an error, a warning icon. Never under a label. */
    destructive: '#FF6467',
    /** Red as a FILL, deep enough for a white label. */
    destructiveFill: '#C8362A',
    border: 'rgba(255, 255, 255, 0.1)',
    /** The green that is read: links, icons, the active tab, a fresh time. Never under a label. */
    tint: '#32B364',
    /** Switch thumb fill — off-white retains contrast against dark track. */
    switchThumb: '#FAFAFA',
    /** Foreground for colored badges/avatars — light glyph so it reads on accent
     *  fills in dark mode (matches light-mode behavior). */
    badgeForeground: '#FFFFFF',
    // --- Legacy aliases (do not remove without updating consumers) ---
    text: '#FAFAFA',
    textSecondary: '#9AA49D',
    backgroundElement: '#232724',
    backgroundSelected: '#232724',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** What {@link Colors} and {@link ContrastColors} both are to a component: a color per token. */
export type ThemeColors = Readonly<Record<ThemeColor, string>>;

/**
 * The palettes for a member who has asked the phone for more contrast (Öka kontrast on iOS, High
 * contrast text on Android). Only what is quiet by design steps up: the second ink, the borders
 * and the greens and reds that are read.
 */
export const ContrastColors: Record<'light' | 'dark', ThemeColors> = {
  light: {
    ...Colors.light,
    mutedForeground: '#37423E',
    textSecondary: '#37423E',
    border: '#8A9691',
    primary: '#0A5F2F',
    tint: '#0A5F2F',
    destructive: '#A00009',
    destructiveFill: '#A00009',
  },
  dark: {
    ...Colors.dark,
    mutedForeground: '#C9D1CC',
    textSecondary: '#C9D1CC',
    border: 'rgba(255, 255, 255, 0.38)',
    tint: '#5FD68A',
    destructive: '#FF9A9A',
  },
};

/**
 * Translucent surface tints used by modal scrims and frosted-glass surfaces.
 * Kept off `Colors` so they don't widen `ThemeColor`; resolved with the active
 * scheme by consumers.
 */
export const SurfaceOverlay = {
  light: {
    /** Frosted-glass tint for trays/toasts floating over light content. */
    glassLight: 'rgba(255,255,255,0.65)',
    /** Frosted-glass tint when used inside an explicitly dark surface. */
    glassDark: 'rgba(8,11,9,0.65)',
    /** Modal/menu scrim — dims content behind a foreground sheet. */
    scrim: 'rgba(0,0,0,0.32)',
  },
  dark: {
    glassLight: 'rgba(255,255,255,0.18)',
    glassDark: 'rgba(8,11,9,0.78)',
    scrim: 'rgba(0,0,0,0.48)',
  },
} as const;

/**
 * Behind a fullscreen photo, and deliberately NOT themed. It used to be
 * `theme.background` — pure white in light mode, which no photo viewer on either
 * platform does (Photos, Google Photos, Instagram are all black). White also
 * washes out the photo's own contrast. Black in both themes.
 */
export const PhotoBackdrop = '#000';

/**
 * Rarity "heat" scale for the rarity badge — a small chip showing the rarity
 * number 0–5, running 0 = rarest (a true rarity) → 5 = most common. Prominence is
 * *graded*, not just hue: the rare end (0/1) is a SOLID, saturated fill so an
 * alarm-worthy bird pops out of the feed and the species list even from the
 * card's top-right corner, while the common end stays quiet but still *stepped*
 * so adjacent levels never blur together: amber (2) → warm tan (3) → cool
 * blue-grey (4) → faint neutral (5). Hues stay clear of the brand green (and the
 * cool 4 leans blue, not teal) so the badge never reads as a primary marker. Kept
 * off `Colors` (like {@link SurfaceOverlay}) so it doesn't widen `ThemeColor`;
 * resolved with the active scheme by `@/lib/rarity`. The light half is the site's
 * `--rarity-*`, so a bird reads the same in both places; every digit clears 4.5:1.
 */
export const RarityScale = {
  light: {
    0: { background: '#C42A20', foreground: '#FFFFFF' },
    1: { background: '#B0540A', foreground: '#FFFFFF' },
    2: { background: '#F2E1AE', foreground: '#765604' },
    3: { background: '#E9E2C8', foreground: '#6B5C2E' },
    4: { background: '#E1E8ED', foreground: '#4F5B66' },
    5: { background: '#EEF3F1', foreground: '#53605B' },
  },
  dark: {
    0: { background: '#C8362A', foreground: '#FFF3F1' },
    1: { background: '#B35304', foreground: '#FFF6EE' },
    2: { background: 'rgba(240,180,60,0.22)', foreground: '#EBC063' },
    3: { background: 'rgba(202,185,140,0.20)', foreground: '#D2C08C' },
    4: { background: 'rgba(150,172,196,0.15)', foreground: '#A6B2C0' },
    5: { background: 'rgba(255,255,255,0.07)', foreground: '#9AA49D' },
  },
} as const;

/**
 * Elevation recipe table. Names map to intent (resting card vs. sheet vs.
 * floating tray), not the raw shadow values. iOS gets a soft, color-quiet shadow;
 * Android relies on the `elevation` prop so we zero `shadowOpacity` there. Spread
 * the matching token via `Platform.select` at the consumer site — see
 * `SurfaceStyles` for the canonical usage.
 */
export type ElevationToken = {
  shadowColor: string;
  shadowOpacity: number;
  shadowRadius: number;
  shadowOffset: { width: number; height: number };
  elevation: number;
};

export const Elevation: Record<'flat' | 'raised' | 'elevated' | 'floating', ElevationToken> = {
  flat: {
    shadowColor: '#000',
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
  raised: {
    shadowColor: '#000',
    shadowOpacity: 0.055,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  elevated: {
    shadowColor: '#000',
    shadowOpacity: 0.09,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
  floating: {
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 18 },
    elevation: 8,
  },
} as const;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  // Android (and any other native platform).
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Shared opacity ramps — keep disabled/dimmed controls visually identical. */
export const Opacity = {
  disabled: 0.5,
} as const;

/**
 * Icon sizes by semantic role, so the same role reads at the same size
 * everywhere: `chipClose` = the ✕ inside a filter chip, `meta` = inline
 * metadata glyphs beside small text, `control` = row chevrons and field
 * adornments, `close` = sheet/fullscreen close buttons, `action` = sheet
 * action-row icons, `header` = nav-bar buttons.
 */
export const IconSize = {
  chipClose: 14,
  meta: 16,
  control: 18,
  close: 20,
  action: 22,
  header: 26,
} as const;

/**
 * Font sizes for raw `TextInput`s, which can't render through `ThemedText`.
 * Values mirror the ThemedText ladder (`default` 16 / `subtitle` 32) so typed
 * text sits on the same scale as displayed text.
 */
export const FontSize = {
  input: 16,
  heading: 19,
  display: 32,
} as const;

export const MaxContentWidth = 800;
