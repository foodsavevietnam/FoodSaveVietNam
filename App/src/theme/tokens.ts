export const COLORS = {
  brand: "#175D25",
  brandDark: "#0F421A",
  brandLight: "#E9F5EC",
  accent: "#FF9818",
  amber: "#FF9818",
  amberDeep: "#C96A00",
  amberLight: "#FFF5E6",
  danger: "#D93829",
  dangerLight: "#FDECEB",
  warning: "#C96A00",
  warningLight: "#FFF5E6",
  bg: "#F5F7F3",
  canvasCream: "#F5F7F3",
  canvasGray: "#F5F7F3",
  surface: "#FFFFFF",
  border: "#E3EAE1",
  text: "#142618",
  textMuted: "#526356",
  textSubtle: "#7B8C7F",
  labelGreenBg: "#E9F5EC",
  labelGreenText: "#175D25",
  labelYellowBg: "#FFF5E6",
  labelYellowText: "#9A5000",
  labelRedBg: "#FDECEB",
  labelRedText: "#B42318",
  // Semantic aliases mapped to MIO authentic palette (no third-party orange-red)
  promo: "#175D25",
  promoLight: "#E9F5EC",
  pickupGoldBg: "#FFF5E6",
  pickupGoldText: "#9A5000",
  mustTryNavy: "#124D1E"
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
  sm: 10,
  md: 14,
  lg: 18,
  full: 9999
} as const;

export type FreshnessLabel = "green" | "yellow" | "red";

export const FRESHNESS_META: Record<
  FreshnessLabel,
  { label: string; shortLabel: string; bg: string; text: string; description: string }
> = {
  green: {
    label: "Nhãn Xanh",
    shortLabel: "🌿 Xanh",
    bg: COLORS.labelGreenBg,
    text: COLORS.labelGreenText,
    description: "Còn hạn tốt ≥ 3 ngày, tiết kiệm ổn định"
  },
  yellow: {
    label: "Nhãn Vàng",
    shortLabel: "⏳ Vàng",
    bg: COLORS.labelYellowBg,
    text: COLORS.labelYellowText,
    description: "Còn 1–2 ngày, ưu đãi sâu"
  },
  red: {
    label: "Nhãn Đỏ · Cứu gấp",
    shortLabel: "⚡ Đỏ",
    bg: COLORS.labelRedBg,
    text: COLORS.labelRedText,
    description: "Hạn trong tối nay, giảm giá tối đa"
  }
};

export function formatVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString("vi-VN")}đ`;
}
