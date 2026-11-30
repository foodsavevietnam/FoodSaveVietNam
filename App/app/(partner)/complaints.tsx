import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import { COMPLAINT_REASON_LABELS } from "../../src/services/complaintClient";
import { listPartnerComplaints, respondToComplaint } from "../../src/services/partnerClient";
import { COLORS, RADIUS, SPACING } from "../../src/theme/tokens";
import type { ComplaintRecord } from "../../src/types/api";
import type { ComplaintRespondAction } from "../../src/types/partner";
import { isPartnerRoleAllowed, PartnerRoleGate } from "./_layout";

type ComplaintFilterKey = "all" | ComplaintRecord["status"];

const STATUS_FILTERS: ReadonlyArray<{ key: ComplaintFilterKey; label: string }> = [
  { key: "all", label: "Tất cả" },
  { key: "open", label: "Chờ phản hồi" },
  { key: "in_review", label: "Đang xét duyệt" },
  { key: "resolved", label: "Đã xử lý" }
];

function formatComplaintStatus(status: ComplaintRecord["status"]): {
  label: string;
  bg: string;
  text: string;
} {
  switch (status) {
    case "open":
      return {
        label: "Chờ cửa hàng phản hồi",
        bg: COLORS.warningLight,
        text: COLORS.warning
      };
    case "in_review":
      return {
        label: "MIO đang phân xử",
        bg: COLORS.brandLight,
        text: COLORS.brandDark
      };
    case "resolved":
      return {
        label: "Đã giải quyết",
        bg: COLORS.labelGreenBg,
        text: COLORS.labelGreenText
      };
    case "rejected":
      return {
        label: "Đã từ chối",
        bg: COLORS.dangerLight,
        text: COLORS.danger
      };
    default:
      return {
        label: status,
        bg: COLORS.bg,
        text: COLORS.textMuted
      };
  }
}

function formatDateTimeVi(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit"
  });
}

export default function PartnerComplaintsCounterScreen(): React.JSX.Element {
  const { user, isAuthenticated } = useAuth();
  const authorized = isAuthenticated && isPartnerRoleAllowed(user);

  const [filter, setFilter] = useState<ComplaintFilterKey>("all");
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadComplaints = useCallback(
    async (selectedFilter: ComplaintFilterKey) => {
      if (!authorized) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      setErrorText(null);
      try {
        const list = await listPartnerComplaints(
          selectedFilter === "all" ? undefined : selectedFilter
        );
        setComplaints(list);
      } catch (err) {
        setErrorText(
          err instanceof Error ? err.message : "Không thể tải danh sách khiếu nại đơn hàng."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authorized]
  );

  useEffect(() => {
    setLoading(true);
    void loadComplaints(filter);
  }, [filter, loadComplaints]);

  const handleRespond = useCallback(
    async (complaintId: string, action: ComplaintRespondAction) => {
      if (submittingId) return;
      const rawNote = notesById[complaintId] ?? "";
      const trimmedNote = rawNote.trim();

      if (action === "dispute" && trimmedNote.length < 5) {
        setErrorText(
          "Vui lòng nhập ghi chú giải trình tối thiểu 5 ký tự trước khi gửi Phản hồi / Tranh chấp."
        );
        return;
      }

      setSubmittingId(complaintId);
      setErrorText(null);
      try {
        const updated = await respondToComplaint(complaintId, {
          action,
          ...(trimmedNote ? { note: trimmedNote } : {})
        });
        setComplaints((prev) =>
          prev.map((c) => (c.id === complaintId ? updated : c))
        );
      } catch (err) {
        setErrorText(
          err instanceof Error
            ? err.message
            : "Không thể gửi phản hồi khiếu nại. Vui lòng thử lại."
        );
      } finally {
        setSubmittingId(null);
      }
    },
    [notesById, submittingId]
  );

  return (
    <PartnerRoleGate>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void loadComplaints(filter);
                }}
                tintColor={COLORS.brand}
              />
            }
          >
            <View style={styles.filterRow}>
              {STATUS_FILTERS.map((item) => {
                const active = filter === item.key;
                return (
                  <Pressable
                    key={item.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onPress={() => setFilter(item.key)}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                  >
                    <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {errorText ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorText}>{errorText}</Text>
              </View>
            ) : null}

            {loading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="large" color={COLORS.brand} />
                <Text style={styles.mutedText}>Đang tải danh sách khiếu nại...</Text>
              </View>
            ) : complaints.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>Không có khiếu nại nào</Text>
                <Text style={styles.mutedText}>
                  Cửa hàng của bạn hiện không có khiếu nại nào ở trạng thái này.
                </Text>
              </View>
            ) : (
              complaints.map((complaint) => {
                const statusMeta = formatComplaintStatus(complaint.status);
                const reasonLabel =
                  COMPLAINT_REASON_LABELS[complaint.reason_code]?.label ?? complaint.reason_code;
                const isBusy = submittingId === complaint.id;
                const noteValue = notesById[complaint.id] ?? "";

                return (
                  <View key={complaint.id} style={styles.complaintCard}>
                    <View style={styles.cardHeader}>
                      <View style={styles.flex}>
                        <Text style={styles.orderLabel}>
                          Đơn hàng #{complaint.order_id.slice(0, 8)}
                        </Text>
                        <Text style={styles.dateText}>
                          Gửi lúc {formatDateTimeVi(complaint.created_at)}
                        </Text>
                      </View>
                      <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
                        <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>
                          {statusMeta.label}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.reasonPill}>
                      <Text style={styles.reasonPillText}>Lý do: {reasonLabel}</Text>
                    </View>

                    <Text style={styles.issueText}>{complaint.issue}</Text>

                    {complaint.image_urls.length > 0 ? (
                      <View style={styles.evidenceRow}>
                        {complaint.image_urls.map((url, idx) => (
                          <Pressable
                            key={`${complaint.id}-img-${idx}`}
                            accessibilityRole="button"
                            accessibilityLabel={`Xem ảnh minh chứng ${idx + 1}`}
                            onPress={() => setPreviewImageUrl(url)}
                            style={styles.thumbWrap}
                          >
                            <Image source={{ uri: url }} style={styles.thumbImg} />
                          </Pressable>
                        ))}
                      </View>
                    ) : null}

                    {complaint.resolution ? (
                      <View style={styles.resolutionBox}>
                        <Text style={styles.resolutionLabel}>Kết quả xử lý / Ghi chú:</Text>
                        <Text style={styles.resolutionText}>{complaint.resolution}</Text>
                      </View>
                    ) : null}

                    {complaint.status === "open" ? (
                      <View style={styles.replySection}>
                        <Text style={styles.replyHeading}>Phản hồi từ cửa hàng (trong 12 giờ)</Text>
                        <TextInput
                          value={noteValue}
                          onChangeText={(txt) =>
                            setNotesById((prev) => ({ ...prev, [complaint.id]: txt }))
                          }
                          placeholder="Nhập lời xin lỗi hoặc giải trình tình trạng gói hàng tại quầy..."
                          placeholderTextColor={COLORS.textSubtle}
                          multiline
                          maxLength={1000}
                          style={styles.noteInput}
                          textAlignVertical="top"
                        />

                        <View style={styles.actionRow}>
                          <Pressable
                            accessibilityRole="button"
                            disabled={isBusy}
                            onPress={() => void handleRespond(complaint.id, "accept")}
                            style={({ pressed }) => [
                              styles.acceptBtn,
                              isBusy && styles.btnDisabled,
                              pressed && styles.btnPressed
                            ]}
                          >
                            {isBusy ? (
                              <ActivityIndicator size="small" color={COLORS.surface} />
                            ) : (
                              <Text style={styles.acceptBtnText}>Đồng ý hoàn tiền</Text>
                            )}
                          </Pressable>

                          <Pressable
                            accessibilityRole="button"
                            disabled={isBusy}
                            onPress={() => void handleRespond(complaint.id, "dispute")}
                            style={({ pressed }) => [
                              styles.disputeBtn,
                              isBusy && styles.btnDisabled,
                              pressed && styles.btnPressed
                            ]}
                          >
                            <Text style={styles.disputeBtnText}>Phản hồi / Tranh chấp</Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </ScrollView>
        </KeyboardAvoidingView>

        {/* Xem phóng to ảnh minh chứng */}
        <Modal
          visible={Boolean(previewImageUrl)}
          transparent
          animationType="fade"
          onRequestClose={() => setPreviewImageUrl(null)}
        >
          <Pressable
            style={styles.previewBackdrop}
            onPress={() => setPreviewImageUrl(null)}
          >
            {previewImageUrl ? (
              <Image
                source={{ uri: previewImageUrl }}
                resizeMode="contain"
                style={styles.previewFullImage}
              />
            ) : null}
            <Text style={styles.previewCloseHint}>Chạm bất kỳ để đóng ảnh</Text>
          </Pressable>
        </Modal>
      </SafeAreaView>
    </PartnerRoleGate>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  flex: {
    flex: 1
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl
  },
  filterRow: {
    flexDirection: "row",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 4
  },
  filterChip: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.sm,
    alignItems: "center"
  },
  filterChipActive: {
    backgroundColor: COLORS.brand
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.textMuted
  },
  filterChipTextActive: {
    color: COLORS.surface
  },
  errorCard: {
    backgroundColor: COLORS.dangerLight,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: SPACING.md
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    lineHeight: 18
  },
  loadingBox: {
    paddingVertical: SPACING.xxl,
    alignItems: "center",
    gap: SPACING.sm
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: "center",
    gap: SPACING.xs
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text
  },
  mutedText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 18
  },
  complaintCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm + 2
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  orderLabel: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text
  },
  dateText: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2
  },
  statusBadge: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "700"
  },
  reasonPill: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.dangerLight,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.sm
  },
  reasonPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.labelRedText
  },
  issueText: {
    fontSize: 14,
    color: COLORS.text,
    lineHeight: 20
  },
  evidenceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm
  },
  thumbWrap: {
    width: 78,
    height: 78,
    borderRadius: RADIUS.sm,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg
  },
  thumbImg: {
    width: "100%",
    height: "100%"
  },
  resolutionBox: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.sm,
    padding: SPACING.sm + 2,
    gap: 2
  },
  resolutionLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.textMuted
  },
  resolutionText: {
    fontSize: 13,
    color: COLORS.text,
    lineHeight: 18
  },
  replySection: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm + 2,
    gap: SPACING.sm
  },
  replyHeading: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text
  },
  noteInput: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    minHeight: 78,
    fontSize: 13,
    color: COLORS.text
  },
  actionRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  acceptBtn: {
    flex: 1,
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm + 3,
    alignItems: "center",
    justifyContent: "center"
  },
  acceptBtnText: {
    color: COLORS.surface,
    fontSize: 13,
    fontWeight: "800"
  },
  disputeBtn: {
    flex: 1,
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: COLORS.accent,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm + 3,
    alignItems: "center",
    justifyContent: "center"
  },
  disputeBtnText: {
    color: COLORS.labelYellowText,
    fontSize: 13,
    fontWeight: "800"
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.9)",
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.lg
  },
  previewFullImage: {
    width: "100%",
    height: "75%"
  },
  previewCloseHint: {
    color: COLORS.surface,
    fontSize: 13,
    fontWeight: "600",
    marginTop: SPACING.md
  },
  btnDisabled: {
    opacity: 0.55
  },
  btnPressed: {
    opacity: 0.82
  }
});
