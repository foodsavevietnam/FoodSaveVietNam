import React from "react";
import { Alert, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type { ProductItem } from "../types/api";
import { COLORS, FRESHNESS_META, RADIUS, SPACING, formatVnd } from "../theme/tokens";
import { computeDiscountPercent } from "../services/catalogClient";
import { formatDistanceKm } from "../services/mapProvider";
import { useCart } from "../context/CartContext";

export interface ProductCardProps {
  product: ProductItem;
  onPress?: (product: ProductItem) => void;
}

export function ProductCard({ product, onPress }: ProductCardProps): React.ReactElement {
  const router = useRouter();
  const { addItem, mutating } = useCart();

  const discountPercent =
    typeof product.discount_percent === "number" && Number.isFinite(product.discount_percent)
      ? product.discount_percent
      : computeDiscountPercent(product.original_price_cents, product.sale_price_cents);
  const distanceLabel = formatDistanceKm(product.distance_km ?? product.store?.distance_km) ?? "Gần bạn";
  const storeName = product.store?.name ?? "Đối tác Xanh MIO";
  const labelMeta = FRESHNESS_META[product.label] ?? FRESHNESS_META.green;

  const handlePress = (): void => {
    if (onPress) {
      onPress(product);
      return;
    }
    router.push({ pathname: "/product/[id]", params: { id: product.id } });
  };

  const handleQuickAdd = async (): Promise<void> => {
    try {
      await addItem(product.id, 1);
    } catch (err) {
      Alert.alert(
        "Chưa thể thêm món",
        err instanceof Error ? err.message : "Vui lòng đăng nhập để thêm món vào chuyến gom."
      );
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${storeName}, giá ${formatVnd(product.sale_price_cents)}`}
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
        <View style={[styles.freshPill, { backgroundColor: labelMeta.bg }]}>
          <Text style={[styles.freshPillText, { color: labelMeta.text }]}>{labelMeta.shortLabel}</Text>
        </View>
        {discountPercent > 0 ? (
          <View style={styles.discountChip}>
            <Text style={styles.discountChipText}>-{discountPercent}%</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {product.name}
        </Text>

        <View style={styles.partnerLine}>
          <View style={styles.ecoPartnerBadge}>
            <Text style={styles.ecoPartnerText}>🌿 Đối tác Xanh</Text>
          </View>
          <Text style={styles.storeSub} numberOfLines={1}>
            {storeName}
          </Text>
        </View>

        <Text style={styles.metaRow} numberOfLines={1}>
          ★ {product.store?.rating ?? 4.8} • Cách {distanceLabel}
          {product.pickup_window ? ` • Lấy ${product.pickup_window}` : ""}
        </Text>

        <View style={styles.softChipRow}>
          <View style={styles.greenSoftChip}>
            <Text style={styles.greenSoftChipText}>Ghé lấy 0đ ship</Text>
          </View>
          <View style={styles.amberSoftChip}>
            <Text style={styles.amberSoftChipText}>Còn {product.quantity_available} phần</Text>
          </View>
        </View>

        <View style={styles.bottomRow}>
          <View style={styles.priceGroup}>
            <Text style={styles.salePrice}>{formatVnd(product.sale_price_cents)}</Text>
            {product.original_price_cents > product.sale_price_cents ? (
              <Text style={styles.originalPrice}>{formatVnd(product.original_price_cents)}</Text>
            ) : null}
          </View>

          <Pressable
            onPress={() => {
              void handleQuickAdd();
            }}
            disabled={mutating}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Thêm ${product.name} vào chuyến gom`}
            style={styles.plusBtn}
          >
            <Text style={styles.plusBtnText}>+</Text>
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    backgroundColor: COLORS.surface,
    marginHorizontal: SPACING.md,
    marginBottom: 10,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md
  },
  cardPressed: {
    opacity: 0.92
  },
  mediaWrap: {
    width: 88,
    height: 88,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.brandLight,
    overflow: "hidden",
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
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.brand
  },
  freshPill: {
    position: "absolute",
    top: 5,
    left: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full
  },
  freshPillText: {
    fontSize: 9.5,
    fontWeight: "800"
  },
  discountChip: {
    position: "absolute",
    bottom: 5,
    left: 5,
    backgroundColor: "rgba(20, 38, 24, 0.72)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full
  },
  discountChipText: {
    color: COLORS.surface,
    fontSize: 9.5,
    fontWeight: "700"
  },
  body: {
    flex: 1,
    justifyContent: "space-between"
  },
  title: {
    fontSize: 14,
    fontWeight: "800",
    color: COLORS.text,
    lineHeight: 19
  },
  partnerLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 3
  },
  ecoPartnerBadge: {
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: RADIUS.full
  },
  ecoPartnerText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: COLORS.brand
  },
  storeSub: {
    flex: 1,
    fontSize: 11.5,
    color: COLORS.textMuted
  },
  metaRow: {
    fontSize: 11.5,
    color: COLORS.textSubtle,
    marginTop: 2
  },
  softChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginTop: 5
  },
  greenSoftChip: {
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full
  },
  greenSoftChipText: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.brand
  },
  amberSoftChip: {
    backgroundColor: COLORS.amberLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full
  },
  amberSoftChipText: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.amberDeep
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6
  },
  priceGroup: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 5,
    flex: 1
  },
  salePrice: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.brand
  },
  originalPrice: {
    fontSize: 11.5,
    color: COLORS.textSubtle,
    textDecorationLine: "line-through"
  },
  plusBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: COLORS.brand,
    alignItems: "center",
    justifyContent: "center"
  },
  plusBtnText: {
    color: COLORS.surface,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 20
  }
});
