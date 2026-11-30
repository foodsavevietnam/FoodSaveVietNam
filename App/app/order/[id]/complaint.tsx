import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import * as FileSystem from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { generateIdempotencyKey } from "../../../src/services/apiClient";
import {
  COMPLAINT_REASON_LABELS,
  compressImageToBudget,
  createComplaint,
  MAX_COMPLAINT_IMAGE_BYTES,
  MAX_COMPLAINT_IMAGE_COUNT,
  MIN_COMPLAINT_ISSUE_LENGTH,
  requestComplaintUploadUrl,
  type CompressedImageResult
} from "../../../src/services/complaintClient";
import { COLORS, RADIUS, SPACING } from "../../../src/theme/tokens";
import type { ComplaintReasonCode, ComplaintRecord } from "../../../src/types/api";

const REASON_CODES: ComplaintReasonCode[] = [
  "spoiled_expired",
  "wrong_item",
  "missing_items",
  "other"
];

async function getFileSizeBytes(uri: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(uri);
  if (info.exists && "size" in info && typeof info.size === "number") {
    return info.size;
  }
  return 0;
}

export default function OrderComplaintScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const orderId = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");

  const [reasonCode, setReasonCode] = useState<ComplaintReasonCode>("spoiled_expired");
  const [issue, setIssue] = useState("");
  const [images, setImages] = useState<CompressedImageResult[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<ComplaintRecord | null>(null);

  // Giữ Idempotency-Key ổn định trong suốt phiên gửi để retry không tạo trùng khiếu nại
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey("complaint"));

  const compressAsset = useCallback(async (asset: ImagePicker.ImagePickerAsset) => {
    const initialSize =
      typeof asset.fileSize === "number" && asset.fileSize > 0
        ? asset.fileSize
        : await getFileSizeBytes(asset.uri);

    return compressImageToBudget(
      {
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        sizeBytes: initialSize > 0 ? initialSize : undefined,
        mimeType: "image/jpeg"
      },
      async ({ uri, maxWidth, quality }) => {
        const manipulated = await ImageManipulator.manipulateAsync(
          uri,
          [{ resize: { width: maxWidth } }],
          {
            compress: quality,
            format: ImageManipulator.SaveFormat.JPEG
          }
        );
        const sizeBytes = await getFileSizeBytes(manipulated.uri);
        return {
          uri: manipulated.uri,
          width: manipulated.width,
          height: manipulated.height,
          sizeBytes,
          contentType: "image/jpeg"
        };
      },
      MAX_COMPLAINT_IMAGE_BYTES
    );
  }, []);

  const handlePickImage = useCallback(
    async (source: "camera" | "gallery") => {
      if (images.length >= MAX_COMPLAINT_IMAGE_COUNT) {
        Alert.alert(
          "Đã đủ số ảnh tối đa",
          `Bạn chỉ có thể đính kèm tối đa ${MAX_COMPLAINT_IMAGE_COUNT} ảnh minh chứng.`
        );
        return;
      }

      setErrorText(null);
      try {
        if (source === "camera") {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            Alert.alert("Cần quyền camera", "Vui lòng cấp quyền camera để chụp ảnh minh chứng.");
            return;
          }
        } else {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            Alert.alert("Cần quyền thư viện ảnh", "Vui lòng cấp quyền thư viện ảnh để chọn ảnh.");
            return;
          }
        }

        const result =
          source === "camera"
            ? await ImagePicker.launchCameraAsync({
                mediaTypes: ["images"],
                quality: 0.9
              })
            : await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ["images"],
                allowsMultipleSelection: true,
                selectionLimit: MAX_COMPLAINT_IMAGE_COUNT - images.length,
                quality: 0.9
              });

        if (result.canceled || !result.assets.length) return;

        setCompressing(true);
        const nextCompressed: CompressedImageResult[] = [];
        for (const asset of result.assets) {
          if (images.length + nextCompressed.length >= MAX_COMPLAINT_IMAGE_COUNT) break;
          const compressed = await compressAsset(asset);
          nextCompressed.push(compressed);
        }
        setImages((prev) => [...prev, ...nextCompressed]);
      } catch (err) {
        setErrorText(
          err instanceof Error
            ? err.message
            : "Không thể nén ảnh xuống dưới 200 KB. Vui lòng chọn ảnh khác."
        );
      } finally {
        setCompressing(false);
      }
    },
    [compressAsset, images.length]
  );

  const handleRemoveImage = useCallback((uri: string) => {
    setImages((prev) => prev.filter((item) => item.uri !== uri));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!orderId) {
      setErrorText("Không tìm thấy mã đơn hàng.");
      return;
    }
    const trimmedIssue = issue.trim();
    if (trimmedIssue.length < MIN_COMPLAINT_ISSUE_LENGTH) {
      setErrorText(`Vui lòng mô tả chi tiết vấn đề tối thiểu ${MIN_COMPLAINT_ISSUE_LENGTH} ký tự.`);
      return;
    }
    if (images.length < 1) {
      setErrorText("Cần ít nhất 1 ảnh minh chứng (đã nén dưới 200 KB) để gửi khiếu nại.");
      return;
    }

    setSubmitting(true);
    setErrorText(null);
    try {
      const uploadedUrls: string[] = [];
      for (const img of images) {
        if (img.sizeBytes > MAX_COMPLAINT_IMAGE_BYTES) {
          throw new Error("Phát hiện ảnh vượt quá 200 KB. Vui lòng chọn lại ảnh.");
        }
        const uploadMeta = await requestComplaintUploadUrl(orderId, img.contentType);
        const uploadRes = await FileSystem.uploadAsync(uploadMeta.signed_url, img.uri, {
          httpMethod: "PUT",
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers: {
            "Content-Type": img.contentType
          }
        });
        if (uploadRes.status < 200 || uploadRes.status >= 300) {
          throw new Error(`Tải ảnh minh chứng lên thất bại (HTTP ${uploadRes.status}).`);
        }
        uploadedUrls.push(uploadMeta.public_url);
      }

      const created = await createComplaint(
        {
          order_id: orderId,
          reason_code: reasonCode,
          issue: trimmedIssue,
          image_urls: uploadedUrls
        },
        idempotencyKeyRef.current
      );

      setSubmitted(created);
      idempotencyKeyRef.current = generateIdempotencyKey("complaint");
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "Gửi khiếu nại thất bại. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }, [images, issue, orderId, reasonCode]);

  if (submitted) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.successBox}>
          <Text style={styles.successTitle}>Đã gửi khiếu nại thành công</Text>
          <Text style={styles.successDesc}>
            Cửa hàng có 12 giờ để phản hồi khiếu nại của bạn. Nếu quá hạn hoặc có tranh chấp,
            MIO FoodSave sẽ tự động tiếp nhận và xử lý hoàn tiền.
          </Text>
          <View style={styles.successMeta}>
            <Text style={styles.metaLine}>Mã khiếu nại: {submitted.id.slice(0, 8)}</Text>
            <Text style={styles.metaLine}>
              Lý do: {COMPLAINT_REASON_LABELS[submitted.reason_code]?.label ?? submitted.reason_code}
            </Text>
            <Text style={styles.metaLine}>Số ảnh đã tải: {submitted.image_urls.length}</Text>
          </View>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => router.replace(`/order/${orderId}`)}
            accessibilityRole="button"
          >
            <Text style={styles.primaryBtnText}>Quay lại chi tiết đơn hàng</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityRole="button">
          <Text style={styles.backText}>← Quay lại</Text>
        </Pressable>
        <View style={styles.headerTitleBox}>
          <Text style={styles.headerTitle}>Báo cáo vấn đề đơn hàng</Text>
          <Text style={styles.headerSubtitle}>Đơn #{orderId.slice(0, 8)}</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {errorText ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}

          <Text style={styles.sectionLabel}>1. Chọn lý do khiếu nại</Text>
          <View style={styles.reasonList}>
            {REASON_CODES.map((code) => {
              const meta = COMPLAINT_REASON_LABELS[code];
              const active = reasonCode === code;
              return (
                <Pressable
                  key={code}
                  onPress={() => setReasonCode(code)}
                  style={[styles.reasonCard, active && styles.reasonCardActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                >
                  <View style={styles.reasonHeader}>
                    <View style={[styles.radioOuter, active && styles.radioOuterActive]}>
                      {active ? <View style={styles.radioInner} /> : null}
                    </View>
                    <Text style={[styles.reasonTitle, active && styles.reasonTitleActive]}>
                      {meta.label}
                    </Text>
                  </View>
                  <Text style={styles.reasonDesc}>{meta.description}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.sectionLabel}>
            2. Mô tả chi tiết (tối thiểu {MIN_COMPLAINT_ISSUE_LENGTH} ký tự)
          </Text>
          <View style={styles.inputBox}>
            <TextInput
              value={issue}
              onChangeText={setIssue}
              multiline
              numberOfLines={4}
              maxLength={5000}
              placeholder="Mô tả rõ tình trạng sản phẩm, số lượng thiếu hoặc sai khác..."
              placeholderTextColor={COLORS.textSubtle}
              style={styles.textArea}
              textAlignVertical="top"
            />
            <Text
              style={[
                styles.counterText,
                issue.trim().length < MIN_COMPLAINT_ISSUE_LENGTH && styles.counterWarn
              ]}
            >
              {issue.trim().length}/{MIN_COMPLAINT_ISSUE_LENGTH} ký tự tối thiểu
            </Text>
          </View>

          <Text style={styles.sectionLabel}>
            3. Ảnh minh chứng (bắt buộc ≥ 1 ảnh · tự động nén ≤ 200 KB)
          </Text>
          <View style={styles.pickerRow}>
            <Pressable
              style={styles.outlineBtn}
              onPress={() => void handlePickImage("camera")}
              disabled={compressing || submitting}
              accessibilityRole="button"
            >
              <Text style={styles.outlineBtnText}>Chụp ảnh mới</Text>
            </Pressable>
            <Pressable
              style={styles.outlineBtn}
              onPress={() => void handlePickImage("gallery")}
              disabled={compressing || submitting}
              accessibilityRole="button"
            >
              <Text style={styles.outlineBtnText}>Chọn từ thư viện</Text>
            </Pressable>
          </View>

          {compressing ? (
            <View style={styles.compressingRow}>
              <ActivityIndicator size="small" color={COLORS.brand} />
              <Text style={styles.compressingText}>Đang nén ảnh xuống dưới 200 KB...</Text>
            </View>
          ) : null}

          {images.length > 0 ? (
            <View style={styles.thumbGrid}>
              {images.map((img) => (
                <View key={img.uri} style={styles.thumbCard}>
                  <Image source={{ uri: img.uri }} style={styles.thumbImage} />
                  <View style={styles.thumbBadge}>
                    <Text style={styles.thumbBadgeText}>
                      {Math.max(1, Math.round(img.sizeBytes / 1024))} KB
                    </Text>
                  </View>
                  <Pressable
                    style={styles.removeBtn}
                    onPress={() => handleRemoveImage(img.uri)}
                    accessibilityRole="button"
                  >
                    <Text style={styles.removeBtnText}>✕</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.helperText}>
              Chưa có ảnh nào. Mọi ảnh được nén tự động dưới 200 KB trước khi tải lên.
            </Text>
          )}

          <Pressable
            style={[
              styles.primaryBtn,
              (submitting || compressing || images.length < 1 || issue.trim().length < MIN_COMPLAINT_ISSUE_LENGTH) &&
                styles.primaryBtnDisabled
            ]}
            disabled={
              submitting ||
              compressing ||
              images.length < 1 ||
              issue.trim().length < MIN_COMPLAINT_ISSUE_LENGTH
            }
            onPress={() => void handleSubmit()}
            accessibilityRole="button"
          >
            {submitting ? (
              <ActivityIndicator size="small" color={COLORS.surface} />
            ) : (
              <Text style={styles.primaryBtnText}>Gửi khiếu nại</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SPACING.md
  },
  backBtn: {
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.sm
  },
  backText: {
    color: COLORS.brand,
    fontWeight: "600",
    fontSize: 15
  },
  headerTitleBox: {
    flex: 1
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text
  },
  headerSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl
  },
  errorCard: {
    backgroundColor: COLORS.dangerLight,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: "#FECACA"
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    lineHeight: 18
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: SPACING.xs
  },
  reasonList: {
    gap: SPACING.sm
  },
  reasonCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4
  },
  reasonCardActive: {
    borderColor: COLORS.brand,
    backgroundColor: COLORS.brandLight
  },
  reasonHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: COLORS.textSubtle,
    alignItems: "center",
    justifyContent: "center"
  },
  radioOuterActive: {
    borderColor: COLORS.brand
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.brand
  },
  reasonTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text
  },
  reasonTitleActive: {
    color: COLORS.brandDark
  },
  reasonDesc: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginLeft: 26
  },
  inputBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md
  },
  textArea: {
    minHeight: 96,
    fontSize: 14,
    color: COLORS.text
  },
  counterText: {
    fontSize: 11,
    color: COLORS.textSubtle,
    textAlign: "right",
    marginTop: SPACING.xs
  },
  counterWarn: {
    color: COLORS.warning
  },
  pickerRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  outlineBtn: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center"
  },
  outlineBtnText: {
    color: COLORS.brand,
    fontWeight: "700",
    fontSize: 14
  },
  compressingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  compressingText: {
    fontSize: 13,
    color: COLORS.brandDark
  },
  thumbGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm
  },
  thumbCard: {
    width: 96,
    height: 96,
    borderRadius: RADIUS.sm,
    overflow: "hidden",
    backgroundColor: COLORS.border,
    position: "relative"
  },
  thumbImage: {
    width: "100%",
    height: "100%"
  },
  thumbBadge: {
    position: "absolute",
    bottom: 4,
    left: 4,
    backgroundColor: "rgba(15, 23, 42, 0.78)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm
  },
  thumbBadgeText: {
    color: COLORS.surface,
    fontSize: 10,
    fontWeight: "700"
  },
  removeBtn: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.danger,
    alignItems: "center",
    justifyContent: "center"
  },
  removeBtnText: {
    color: COLORS.surface,
    fontSize: 12,
    fontWeight: "700"
  },
  helperText: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  primaryBtn: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: SPACING.sm
  },
  primaryBtnDisabled: {
    backgroundColor: COLORS.textSubtle
  },
  primaryBtnText: {
    color: COLORS.surface,
    fontWeight: "700",
    fontSize: 15
  },
  successBox: {
    flex: 1,
    padding: SPACING.xl,
    justifyContent: "center",
    gap: SPACING.md
  },
  successTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: COLORS.brandDark,
    textAlign: "center"
  },
  successDesc: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 20
  },
  successMeta: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.xs
  },
  metaLine: {
    fontSize: 13,
    color: COLORS.text
  }
});
