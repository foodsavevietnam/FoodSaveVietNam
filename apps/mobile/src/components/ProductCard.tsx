import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type { ProductItem } from "../types/api";
import { COLORS, RADIUS, SPACING, formatVnd } from "../theme/tokens";
import { computeDiscountPercent } from "../services/catalogClient";
import { formatDistanceKm } from "../services/mapProvider";
import { FreshnessBadge } from "./FreshnessBadge";

export interface ProductCardProps {
  product: ProductItem;
  onPress?: (product: ProductItem) => void;
}

export function ProductCard({ product, onPress }: ProductCardProps): React.ReactElement {
  const router = useRouter();
  const discountPercent =
    typeof product.discount_percent === "number" && Number.isFinite(product.discount_percent)
      ? product.discount_percent
      : computeDiscountPercent(product.original_price_cents, product.sale_price_cents);
  const distanceLabel = formatDistanceKm(product.distance_km ?? product.store?.distance_km);
  const storeName = product.store?.name ?? "Cửa hàng đối tác MIO";

  const handlePress = (): void => {
    if (onPress) {
      onPress(product);
      return;
    }
    router.push({ pathname: "/product/[id]", params: { id: product.id } });
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, giá ${formatVnd(product.sale_price_cents)}`}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.mediaWrap}>
        {product.image_url ? (
          <Image source={{ uri: product.image_url }} style={styles.image} resizeMode="cover" />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Text style={styles.placeholderText}>MIO</Text>
          </View>
        )}
        <View style={styles.badgeOverlay}>
          <FreshnessBadge label={product.label} compact />
        </View>
        {discountPercent > 0 ? (
          <View style={styles.discountOverlay}>
            <Text style={styles.discountText}>-{discountPercent}%</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <View style={styles.storeRow}>
          <Text style={styles.storeName} numberOfLines={1}>
            {storeName}
          </Text>
          {distanceLabel ? (
            <View style={styles.distanceBadge}>
              <Text style={styles.distanceText}>{distanceLabel}</Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.title} numberOfLines={2}>
          {product.name}
        </Text>

        <View style={styles.priceRow}>
          <Text style={styles.salePrice}>{formatVnd(product.sale_price_cents)}</Text>
          {product.original_price_cents > product.sale_price_cents ? (
            <Text style={styles.originalPrice}>{formatVnd(product.original_price_cents)}</Text>
          ) : null}
        </View>

        <View style={styles.footerRow}>
          <Text
            style={[
              styles.stockText,
              product.quantity_available <= 3 && styles.stockUrgent
            ]}
          >
            Còn {product.quantity_available} phần
          </Text>
          {product.pickup_window ? (
            <Text style={styles.pickupText} numberOfLines={1}>
              Lấy: {product.pickup_window}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
    marginBottom: SPACING.md
  },
  cardPressed: {
    opacity: 0.92
  },
  mediaWrap: {
    width: 116,
    minHeight: 124,
    backgroundColor: COLORS.brandLight,
    position: "relative"
  },
  image: {
    width: "100%",
    height: "100%"
  },
  imagePlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.brandLight
  },
  placeholderText: {
    color: COLORS.brandDark,
    fontWeight: "800",
    fontSize: 16,
    letterSpacing: 1
  },
  badgeOverlay: {
    position: "absolute",
    top: SPACING.xs + 2,
    left: SPACING.xs + 2
  },
  discountOverlay: {
    position: "absolute",
    bottom: SPACING.xs + 2,
    left: SPACING.xs + 2,
    backgroundColor: COLORS.danger,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  discountText: {
    color: COLORS.surface,
    fontSize: 11,
    fontWeight: "800"
  },
  body: {
    flex: 1,
    padding: SPACING.md,
    justifyContent: "space-between",
    gap: 6
  },
  storeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.xs
  },
  storeName: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: "600"
  },
  distanceBadge: {
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full
  },
  distanceText: {
    fontSize: 11,
    color: COLORS.brandDark,
    fontWeight: "700"
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
    lineHeight: 20
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: SPACING.sm
  },
  salePrice: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.brand
  },
  originalPrice: {
    fontSize: 12,
    color: COLORS.textSubtle,
    textDecorationLine: "line-through"
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.xs
  },
  stockText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: "600"
  },
  stockUrgent: {
    color: COLORS.danger
  },
  pickupText: {
    fontSize: 11,
    color: COLORS.textSubtle,
    flexShrink: 1
  }
});
