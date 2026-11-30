import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { FRESHNESS_META, RADIUS, SPACING, type FreshnessLabel } from "../theme/tokens";

export interface FreshnessBadgeProps {
  label: FreshnessLabel;
  compact?: boolean;
  showDescription?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function FreshnessBadge({
  label,
  compact = false,
  showDescription = false,
  style
}: FreshnessBadgeProps): React.ReactElement {
  const meta = FRESHNESS_META[label] ?? FRESHNESS_META.green;

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`${meta.label}. ${meta.description}`}
      style={[styles.container, { backgroundColor: meta.bg }, compact && styles.compact, style]}
    >
      <View style={styles.row}>
        <View style={[styles.dot, { backgroundColor: meta.text }]} />
        <Text style={[styles.text, { color: meta.text }, compact && styles.compactText]} numberOfLines={1}>
          {compact ? meta.shortLabel : meta.label}
        </Text>
      </View>
      {showDescription ? (
        <Text style={[styles.description, { color: meta.text }]}>{meta.description}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: "flex-start",
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 1,
    borderRadius: RADIUS.full
  },
  compact: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: RADIUS.full
  },
  text: {
    fontSize: 12,
    fontWeight: "700"
  },
  compactText: {
    fontSize: 11
  },
  description: {
    fontSize: 12,
    marginTop: 2,
    fontWeight: "500"
  }
});
