import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View
} from "react-native";
import * as Location from "expo-location";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "../../../src/context/AuthContext";
import {
  listOrderMessages,
  markOrderMessagesRead,
  MAX_CHAT_MESSAGE_LENGTH,
  sendOrderMessage,
  type OrderChatThreadData
} from "../../../src/services/buyerEngagementClient";
import {
  clearCustomerLocation,
  reportCustomerEtaLocation,
  setLocationConsent
} from "../../../src/services/customerLocationClient";
import { COLORS, RADIUS, SPACING } from "../../../src/theme/tokens";

type ChatMessageItem = OrderChatThreadData["messages"][number];

const POLL_INTERVAL_MS = 12_000;

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

export default function OrderChatScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const isPartner = user?.role === "partner";
  const myRole: "customer" | "partner" = isPartner ? "partner" : "customer";
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const orderId = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [canSend, setCanSend] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [errorText, setErrorText] = useState<string | null>(null);

  // Chia sẻ vị trí ETA đang tới lấy hàng
  const [etaEnabled, setEtaEnabled] = useState(false);
  const [etaBusy, setEtaBusy] = useState(false);
  const [etaStatusText, setEtaStatusText] = useState<string | null>(null);

  const listRef = useRef<FlatList<ChatMessageItem> | null>(null);
  const locationSubRef = useRef<Location.LocationSubscription | null>(null);
  const etaEnabledRef = useRef(false);

  const loadThread = useCallback(
    async (silent = false) => {
      if (!orderId) {
        setErrorText("Không tìm thấy mã đơn hàng.");
        setLoading(false);
        return;
      }
      if (!silent) setErrorText(null);
      try {
        const data = await listOrderMessages(orderId);
        setMessages(data.messages);
        setCanSend(data.can_send);
        if (data.messages.some((m) => m.sender_role !== myRole && !m.read_at)) {
          void markOrderMessagesRead(orderId).catch(() => undefined);
        }
      } catch (err) {
        if (!silent) {
          setErrorText(err instanceof Error ? err.message : "Không thể tải cuộc trò chuyện.");
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [myRole, orderId]
  );

  useEffect(() => {
    void loadThread(false);
    if (!orderId) return;
    const timer = setInterval(() => {
      void loadThread(true);
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [loadThread, orderId]);

  const stopEtaSharing = useCallback(async (clearServer: boolean) => {
    if (locationSubRef.current) {
      locationSubRef.current.remove();
      locationSubRef.current = null;
    }
    const wasEnabled = etaEnabledRef.current;
    etaEnabledRef.current = false;
    setEtaEnabled(false);
    setEtaStatusText(null);

    if (clearServer && wasEnabled) {
      try {
        await clearCustomerLocation();
      } catch {
        // Bỏ qua lỗi mạng khi dọn vị trí để không cản trải nghiệm người dùng
      }
    }
  }, []);

  // Tự động tắt & xóa vị trí ETA ngay khi rời màn hình
  useEffect(() => {
    return () => {
      if (locationSubRef.current) {
        locationSubRef.current.remove();
        locationSubRef.current = null;
      }
      if (etaEnabledRef.current) {
        etaEnabledRef.current = false;
        void clearCustomerLocation().catch(() => undefined);
      }
    };
  }, []);

  const startEtaSharing = useCallback(async () => {
    if (!orderId) return;
    setEtaBusy(true);
    setErrorText(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== Location.PermissionStatus.GRANTED) {
        Alert.alert(
          "Chưa có quyền vị trí",
          "Bạn cần cấp quyền vị trí khi dùng ứng dụng để chia sẻ thời gian dự kiến tới lấy hàng cho cửa hàng."
        );
        return;
      }

      await setLocationConsent(true);

      const pushFix = async (coords: Location.LocationObjectCoords, timestamp?: number) => {
        const accuracy = typeof coords.accuracy === "number" ? coords.accuracy : undefined;
        try {
          const result = await reportCustomerEtaLocation({
            orderId,
            lat: coords.latitude,
            lng: coords.longitude,
            accuracy_m: accuracy,
            recorded_at: timestamp ? new Date(timestamp).toISOString() : new Date().toISOString()
          });
          if (result.stored) {
            setEtaStatusText(`Đã cập nhật ETA lúc ${formatMessageTime(new Date().toISOString())}`);
          }
        } catch (err) {
          setEtaStatusText(
            err instanceof Error ? err.message : "Chưa thể cập nhật vị trí lúc này."
          );
        }
      };

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced
      });
      etaEnabledRef.current = true;
      setEtaEnabled(true);
      await pushFix(current.coords, current.timestamp);

      locationSubRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 60_000,
          distanceInterval: 50
        },
        (loc) => {
          if (!etaEnabledRef.current) return;
          void pushFix(loc.coords, loc.timestamp);
        }
      );
    } catch (err) {
      await stopEtaSharing(true);
      Alert.alert(
        "Không thể bật chia sẻ ETA",
        err instanceof Error ? err.message : "Vui lòng kiểm tra GPS và thử lại."
      );
    } finally {
      setEtaBusy(false);
    }
  }, [orderId, stopEtaSharing]);

  const handleToggleEta = useCallback(
    (nextValue: boolean) => {
      if (etaBusy) return;
      if (!nextValue) {
        setEtaBusy(true);
        void stopEtaSharing(true).finally(() => setEtaBusy(false));
        return;
      }

      Alert.alert(
        "Chia sẻ vị trí đang tới lấy hàng (ETA)",
        "MIO chỉ gửi vị trí khi màn hình này đang mở (tối đa 1 lần mỗi phút) để tính thời gian dự kiến tới lấy hàng cho cửa hàng. Cửa hàng chỉ thấy số phút/km ước tính, không thấy tọa độ chính xác và dữ liệu sẽ tự xóa ngay khi bạn tắt hoặc rời màn hình.",
        [
          { text: "Để sau", style: "cancel" },
          {
            text: "Đồng ý chia sẻ",
            onPress: () => {
              void startEtaSharing();
            }
          }
        ]
      );
    },
    [etaBusy, startEtaSharing, stopEtaSharing]
  );

  const handleSend = useCallback(async () => {
    const trimmed = draft.trim();
    if (!trimmed || !orderId || sending || !canSend) return;
    setSending(true);
    setErrorText(null);
    try {
      const sent = await sendOrderMessage(orderId, trimmed);
      setMessages((prev) => [...prev, sent]);
      setDraft("");
      setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 60);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "Gửi tin nhắn thất bại.");
    } finally {
      setSending(false);
    }
  }, [canSend, draft, orderId, sending]);

  const renderMessage = ({ item }: { item: ChatMessageItem }) => {
    if (item.sender_role === "system") {
      return (
        <View style={styles.systemBubble}>
          <Text style={styles.systemText}>{item.body}</Text>
        </View>
      );
    }
    const isMine = item.sender_role === myRole;
    return (
      <View style={[styles.messageRow, isMine ? styles.messageRowMine : styles.messageRowOther]}>
        <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleOther]}>
          <Text style={[styles.bubbleText, isMine ? styles.bubbleTextMine : styles.bubbleTextOther]}>
            {item.body}
          </Text>
          <Text style={[styles.timeText, isMine ? styles.timeTextMine : styles.timeTextOther]}>
            {formatMessageTime(item.created_at)}
            {isMine && item.read_at ? " · Đã xem" : ""}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityRole="button">
          <Text style={styles.backText}>← Quay lại</Text>
        </Pressable>
        <View style={styles.headerTitleBox}>
          <Text style={styles.headerTitle}>
            {isPartner ? "Nhắn tin với khách hàng" : "Nhắn tin với cửa hàng"}
          </Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            Đơn #{orderId.slice(0, 8)}
          </Text>
        </View>
      </View>

      {/* Thẻ bật/tắt chia sẻ vị trí ETA (chỉ dành cho vai trò người mua, tránh 403 với đối tác) */}
      {!isPartner ? (
        <View style={styles.etaCard}>
          <View style={styles.etaTextCol}>
            <Text style={styles.etaTitle}>Chia sẻ vị trí đang tới lấy hàng (ETA)</Text>
            <Text style={styles.etaSubtitle}>
              {etaEnabled
                ? etaStatusText ?? "Đang chia sẻ ETA cho cửa hàng · tự tắt khi rời màn hình"
                : "Giúp cửa hàng chuẩn bị món nóng hổi đúng lúc bạn đến"}
            </Text>
          </View>
          {etaBusy ? (
            <ActivityIndicator size="small" color={COLORS.brand} />
          ) : (
            <Switch
              value={etaEnabled}
              onValueChange={handleToggleEta}
              disabled={!canSend}
              trackColor={{ false: COLORS.border, true: COLORS.brandLight }}
              thumbColor={etaEnabled ? COLORS.brand : COLORS.textSubtle}
            />
          )}
        </View>
      ) : null}

      {errorText ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{errorText}</Text>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={COLORS.brand} />
            <Text style={styles.mutedText}>Đang tải tin nhắn...</Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void loadThread(false);
                }}
                tintColor={COLORS.brand}
              />
            }
            ListEmptyComponent={
              <View style={styles.centerBox}>
                <Text style={styles.emptyTitle}>Chưa có tin nhắn nào</Text>
                <Text style={styles.mutedText}>
                  Hãy nhắn cửa hàng nếu bạn cần hướng dẫn đường đi hoặc giờ đến nhận hàng.
                </Text>
              </View>
            }
          />
        )}

        {!canSend ? (
          <View style={styles.closedBar}>
            <Text style={styles.closedText}>
              Cuộc trò chuyện của đơn hàng này đã đóng. Bạn chỉ có thể xem lại lịch sử tin nhắn.
            </Text>
          </View>
        ) : (
          <View style={styles.composerWrap}>
            <View style={styles.composerInputWrap}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Nhập tin nhắn cho cửa hàng..."
                placeholderTextColor={COLORS.textSubtle}
                maxLength={MAX_CHAT_MESSAGE_LENGTH}
                multiline
                style={styles.composerInput}
              />
              <Text style={styles.charCount}>
                {draft.length}/{MAX_CHAT_MESSAGE_LENGTH}
              </Text>
            </View>
            <Pressable
              onPress={() => void handleSend()}
              disabled={sending || !draft.trim()}
              style={[
                styles.sendBtn,
                (sending || !draft.trim()) && styles.sendBtnDisabled
              ]}
              accessibilityRole="button"
            >
              {sending ? (
                <ActivityIndicator size="small" color={COLORS.surface} />
              ) : (
                <Text style={styles.sendBtnText}>Gửi</Text>
              )}
            </Pressable>
          </View>
        )}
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
  etaCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.surface,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md
  },
  etaTextCol: {
    flex: 1,
    gap: 2
  },
  etaTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text
  },
  etaSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    lineHeight: 16
  },
  errorBanner: {
    backgroundColor: COLORS.dangerLight,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm
  },
  errorBannerText: {
    color: COLORS.danger,
    fontSize: 13
  },
  listContent: {
    padding: SPACING.lg,
    gap: SPACING.sm,
    flexGrow: 1
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
    gap: SPACING.sm
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  mutedText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: "center"
  },
  systemBubble: {
    alignSelf: "center",
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    marginVertical: SPACING.xs
  },
  systemText: {
    fontSize: 12,
    color: COLORS.brandDark,
    textAlign: "center"
  },
  messageRow: {
    flexDirection: "row",
    marginVertical: 2
  },
  messageRowMine: {
    justifyContent: "flex-end"
  },
  messageRowOther: {
    justifyContent: "flex-start"
  },
  bubble: {
    maxWidth: "80%",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md
  },
  bubbleMine: {
    backgroundColor: COLORS.brand,
    borderBottomRightRadius: 4
  },
  bubbleOther: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomLeftRadius: 4
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 20
  },
  bubbleTextMine: {
    color: COLORS.surface
  },
  bubbleTextOther: {
    color: COLORS.text
  },
  timeText: {
    fontSize: 10,
    marginTop: 4
  },
  timeTextMine: {
    color: COLORS.brandLight,
    textAlign: "right"
  },
  timeTextOther: {
    color: COLORS.textSubtle
  },
  closedBar: {
    backgroundColor: COLORS.warningLight,
    padding: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border
  },
  closedText: {
    fontSize: 13,
    color: COLORS.warning,
    textAlign: "center"
  },
  composerWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    padding: SPACING.md,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: SPACING.sm
  },
  composerInputWrap: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm
  },
  composerInput: {
    fontSize: 14,
    color: COLORS.text,
    maxHeight: 100
  },
  charCount: {
    fontSize: 10,
    color: COLORS.textSubtle,
    textAlign: "right",
    marginTop: 2
  },
  sendBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    minWidth: 68,
    alignItems: "center",
    justifyContent: "center"
  },
  sendBtnDisabled: {
    backgroundColor: COLORS.textSubtle
  },
  sendBtnText: {
    color: COLORS.surface,
    fontWeight: "700",
    fontSize: 14
  }
});
