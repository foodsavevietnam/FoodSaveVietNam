export const COLORS = {
  brand: "#1B7F4B",
  brandDark: "#135D36",
  brandLight: "#E8F6EE",
  accent: "#F59E0B",
  danger: "#DC2626",
  dangerLight: "#FEF2F2",
  warning: "#D97706",
  warningLight: "#FFFBEB",
  bg: "#F8FAF9",
  surface: "#FFFFFF",
  border: "#E2E8F0",
  text: "#0F172A",
  textMuted: "#475569",
  textSubtle: "#94A3B8",
  labelGreenBg: "#DCFCE7",
  labelGreenText: "#166534",
  labelYellowBg: "#FEF3C7",
  labelYellowText: "#92400E",
  labelRedBg: "#FEE2E2",
  labelRedText: "#991B1B"
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 9999
} as const;

export type FreshnessLabel = "green" | "yellow" | "red";

export const FRESHNESS_META: Record<
  FreshnessLabel,
  { label: string; shortLabel: string; bg: string; text: string; description: string }
> = {
  green: {
    label: "Nhãn Xanh",
    shortLabel: "Xanh",
    bg: COLORS.labelGreenBg,
    text: COLORS.labelGreenText,
    description: "Còn hạn tốt, tiết kiệm ổn định"
  },
  yellow: {
    label: "Nhãn Vàng",
    shortLabel: "Vàng",
    bg: COLORS.labelYellowBg,
    text: COLORS.labelYellowText,
    description: "Sắp cận hạn, ưu đãi sâu"
  },
  red: {
    label: "Nhãn Đỏ · Cứu gấp",
    shortLabel: "Đỏ",
    bg: COLORS.labelRedBg,
    text: COLORS.labelRedText,
    description: "Hạn trong ngày, giảm giá tối đa"
  }
};

export function formatVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString("vi-VN")}đ`;
}
