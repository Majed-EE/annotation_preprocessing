// AoE Collection — Dark-First Utility theme tokens
export const colors = {
  surface: "#111111",
  onSurface: "#F5F5F5",
  surfaceSecondary: "#1C1C1E",
  onSurfaceSecondary: "#A1A1A5",
  surfaceTertiary: "#2C2C2E",
  onSurfaceTertiary: "#8E8E93",
  surfaceInverse: "#F5F5F5",
  onSurfaceInverse: "#111111",
  brand: "#FF7A00",
  brandPrimary: "#FF7A00",
  onBrandPrimary: "#111111",
  brandSecondary: "#FF9F40",
  brandTertiary: "#40220A",
  onBrandTertiary: "#FF7A00",
  success: "#32D74B",
  warning: "#FFD60A",
  error: "#FF453A",
  info: "#64D2FF",
  border: "#2C2C2E",
  borderStrong: "#48484A",
  divider: "#1C1C1E",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
};

export const radius = {
  sm: 4,
  md: 8,
  lg: 16,
  pill: 999,
};

export const fonts = {
  // Display — Rajdhani (condensed, high impact)
  displayRegular: "Rajdhani-Regular",
  displayMedium: "Rajdhani-Medium",
  displaySemiBold: "Rajdhani-SemiBold",
  displayBold: "Rajdhani-Bold",
  // Text — IBM Plex Sans
  textRegular: "IBMPlexSans-Regular",
  textMedium: "IBMPlexSans-Medium",
  textSemiBold: "IBMPlexSans-SemiBold",
  textBold: "IBMPlexSans-Bold",
};

export const type = {
  sm: 12,
  base: 14,
  lg: 16,
  xl: 20,
  xxl: 24,
};

// Convert an HSL hue into a usable accent color string for clip thumbnails.
export function hueColor(hue: number, sat = 55, light = 22) {
  return `hsl(${hue}, ${sat}%, ${light}%)`;
}
