import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View
} from "react-native";
import { MobileApiError } from "../../src/services/apiClient";
import { secureStorage } from "../../src/services/secureStorage";
import {
  defaultVolunteerGpsTracker,
  setVolunteerLocationConsent,
  stopNativeBackgroundGps,
  type VolunteerGpsPersistedState
} from "../../src/services/volunteerBackgroundGps";
import {
  getStoredVolunteerSession,
  getVolunteerProfile,
  listVolunteerTasks,
  logoutVolunteer,
  registerVolunteerPushDevice,
  setVolunteerActive,
  setVolunteerUnauthorizedHandler,
  unregisterVolunteerPushDevice,
  type VolunteerPhotoContentType
} from "../../src/services/volunteerClient";
import {
  flushProofPhotoQueue,
  listQueuedProofPhotos
} from "../../src/services/volunteerProofQueue";
import { COLORS, RADIUS, SPACING } from "../../src/theme/tokens";
import type { MobilePlatform } from "../../src/types/api";
import type { QueuedProofPhoto, VolunteerProfile, VolunteerTaskItem } from "../../src/types/volunteer";

type TaskListTab = "active" | "history";

type ExtendedTaskFields = VolunteerTaskItem & {
  does_pickup?: boolean;
  does_distribute?: boolean;
  my_pickup?: { share?: number; done_at?: string | null } | null;
  my_distribute?: { share?: number; done_at?: string | null } | null;
  distribution_done_at?: string | null;
};

const VOLUNTEER_PUSH_TOKEN_KEY = "mio_vol_push_device_token_v1";
const VOLUNTEER_CONSENT_STORAGE_KEY = "mio_vol_location_consent_v1";

async function uploadProofPhotoBinary(
  signedUrl: string,
  localUri: string,
  contentType: VolunteerPhotoContentType
): Promise<void> {
  const localResponse = await fetch(localUri);
  const blob = await localResponse.blob();
  const putRes = await fetch(signedUrl, {
    method: "PUT",
    headers: {
      "Content-Type": contentType
    },
    body: blob
  });
  if (!putRes.ok) {
    throw new Error(`Tải ảnh minh chứng thất bại (HTTP ${putRes.status}).`);
  }
}

function isTaskCompletedForVolunteer(task: VolunteerTaskItem): boolean {
  if (task.done_at) return true;
  const ext = task as ExtendedTaskFields;
  if (ext.does_pickup !== undefined || ext.does_distribute !== undefined) {
    const hasAnyRole = Boolean(ext.does_pickup || ext.does_distribute);
    const pickupDone = !ext.does_pickup || Boolean(ext.my_pickup?.done_at);
    const distributeDone = !ext.does_distribute || Boolean(ext.my_distribute?.done_at);
    return hasAnyRole && pickupDone && distributeDone;
  }
  const normalizedStatus = (task.status || "").toLowerCase();
  return (
    normalizedStatus === "completed" ||
    normalizedStatus === "distributed" ||
    normalizedStatus === "done" ||
    normalizedStatus === "cancelled" ||
    normalizedStatus === "expired"
  );
}

function formatTaskStatus(task: VolunteerTaskItem): {
  label: string;
  bg: string;
  text: string;
} {
  if (isTaskCompletedForVolunteer(task)) {
    return {
      label: "Đã hoàn tất",
      bg: COLORS.labelGreenBg,
      text: COLORS.labelGreenText
    };
  }
  const s = (task.status || "").toLowerCase();
  if (s === "in_route") {
    return {
      label: "Đang di chuyển",
      bg: COLORS.brandLight,
      text: COLORS.brandDark
    };
  }
  if (s === "completed") {
    return {
      label: "Chờ phân phát",
      bg: COLORS.labelYellowBg,
      text: COLORS.labelYellowText
    };
  }
  return {
    label: "Chờ xuất phát",
    bg: COLORS.warningLight,
    text: COLORS.warning
  };
}

function formatStageBadge(stage?: VolunteerTaskItem["stage"]): string {
  if (stage === "distribute") return "Phân phát";
  if (stage === "pickup") return "Nhận hàng";
  return "Nhiệm vụ";
}

function formatQuantityAndWeight(task: VolunteerTaskItem): string {
  const parts: string[] = [];
  if (typeof task.quantity === "number" && task.quantity > 0) {
    parts.push(`${task.quantity} ${task.unit || "suất"}`);
  }
  if (typeof task.weight_kg === "number" && task.weight_kg > 0) {
    parts.push(`${task.weight_kg} kg`);
  }
  if (parts.length === 0 && task.title) {
    return task.title;
  }
  return parts.length > 0 ? parts.join(" · ") : "Lô thực phẩm quyên góp";
}

export default function VolunteerDashboardScreen(): React.JSX.Element {
  const router = useRouter();

  const [profile, setProfile] = useState<VolunteerProfile | null>(null);
  const [tasks, setTasks] = useState<VolunteerTaskItem[]>([]);
  const [queuedPhotos, setQueuedPhotos] = useState<QueuedProofPhoto[]>([]);
  const [gpsState, setGpsState] = useState<VolunteerGpsPersistedState>({
    activeDonationId: null,
    lastSentAtMs: null,
    lastLat: null,
    lastLng: null
  });
  const [locationConsent, setLocationConsentState] = useState<boolean>(false);
  const [pushEnabled, setPushEnabled] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<TaskListTab>("active");

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [dutyBusy, setDutyBusy] = useState<boolean>(false);
  const [consentBusy, setConsentBusy] = useState<boolean>(false);
  const [flushingQueue, setFlushingQueue] = useState<boolean>(false);
  const [pushBusy, setPushBusy] = useState<boolean>(false);
  const [loggingOut, setLoggingOut] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    setVolunteerUnauthorizedHandler(() => {
      router.replace("/(volunteer)/login");
    });
    return () => {
      setVolunteerUnauthorizedHandler(null);
    };
  }, [router]);

  const loadDashboard = useCallback(async () => {
    setErrorText(null);
    const storedSession = await getStoredVolunteerSession();
    if (!storedSession.token && !storedSession.refreshToken) {
      setLoading(false);
      setRefreshing(false);
      router.replace("/(volunteer)/login");
      return;
    }

    try {
      const [loadedProfile, loadedTasks, loadedQueue, loadedGps, storedConsent, storedPush] =
        await Promise.all([
          getVolunteerProfile(),
          listVolunteerTasks(),
          listQueuedProofPhotos(),
          defaultVolunteerGpsTracker.getState(),
          secureStorage.getItem(VOLUNTEER_CONSENT_STORAGE_KEY),
          secureStorage.getItem(VOLUNTEER_PUSH_TOKEN_KEY)
        ]);

      setProfile(loadedProfile);
      setTasks(loadedTasks);
      setQueuedPhotos(loadedQueue);
      setGpsState(loadedGps);
      setLocationConsentState(storedConsent === "1" || Boolean(loadedGps.activeDonationId));
      setPushEnabled(Boolean(storedPush));

      // Tự động đồng bộ ảnh minh chứng ngoại tuyến khi quay lại màn hình có mạng
      if (loadedQueue.length > 0) {
        void flushProofPhotoQueue(uploadProofPhotoBinary)
          .then(async (res) => {
            if (res.uploaded > 0) {
              setQueuedPhotos(await listQueuedProofPhotos());
            }
          })
          .catch(() => undefined);
      }
    } catch (err) {
      if (err instanceof MobileApiError && (err.status === 401 || err.status === 403)) {
        router.replace("/(volunteer)/login");
        return;
      }
      setErrorText(
        err instanceof Error
          ? err.message
          : "Không thể tải dữ liệu tình nguyện viên. Kéo xuống để thử lại."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard])
  );

  const handleToggleDuty = useCallback(
    async (nextActive: boolean) => {
      if (dutyBusy) return;
      setDutyBusy(true);
      try {
        const updated = await setVolunteerActive(nextActive);
        setProfile(updated);
        if (!nextActive) {
          await defaultVolunteerGpsTracker.stopAndClear();
          await stopNativeBackgroundGps();
          setGpsState(await defaultVolunteerGpsTracker.getState());
        }
      } catch (err) {
        Alert.alert(
          "Không thể đổi trạng thái trực ca",
          err instanceof Error ? err.message : "Vui lòng thử lại sau."
        );
      } finally {
        setDutyBusy(false);
      }
    },
    [dutyBusy]
  );

  const handleToggleLocationConsent = useCallback(
    async (nextConsent: boolean) => {
      if (consentBusy) return;
      setConsentBusy(true);
      try {
        await setVolunteerLocationConsent(nextConsent);
        if (nextConsent) {
          await secureStorage.setItem(VOLUNTEER_CONSENT_STORAGE_KEY, "1");
          setLocationConsentState(true);
        } else {
          await secureStorage.deleteItem(VOLUNTEER_CONSENT_STORAGE_KEY);
          setLocationConsentState(false);
          await defaultVolunteerGpsTracker.stopAndClear();
          await stopNativeBackgroundGps();
          setGpsState(await defaultVolunteerGpsTracker.getState());
        }
      } catch (err) {
        Alert.alert(
          "Không thể cập nhật quyền vị trí",
          err instanceof Error ? err.message : "Vui lòng kiểm tra kết nối mạng và thử lại."
        );
      } finally {
        setConsentBusy(false);
      }
    },
    [consentBusy]
  );

  const handleFlushQueue = useCallback(async () => {
    if (flushingQueue) return;
    setFlushingQueue(true);
    try {
      const res = await flushProofPhotoQueue(uploadProofPhotoBinary);
      const [remainingItems, refreshedTasks] = await Promise.all([
        listQueuedProofPhotos(),
        listVolunteerTasks().catch(() => tasks)
      ]);
      setQueuedPhotos(remainingItems);
      setTasks(refreshedTasks);
      if (res.remaining === 0) {
        Alert.alert("Đồng bộ hoàn tất", `Đã tải lên thành công ${res.uploaded} ảnh minh chứng.`);
      } else {
        Alert.alert(
          "Đồng bộ một phần",
          `Đã tải ${res.uploaded} ảnh, còn ${res.remaining} ảnh sẽ tự giữ an toàn để thử lại khi mạng ổn định.`
        );
      }
    } catch (err) {
      Alert.alert(
        "Chưa thể đồng bộ",
        err instanceof Error ? err.message : "Ảnh vẫn được lưu an toàn trong thiết bị."
      );
    } finally {
      setFlushingQueue(false);
    }
  }, [flushingQueue, tasks]);

  const handleToggleVolunteerPush = useCallback(async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushEnabled) {
        const savedToken = await secureStorage.getItem(VOLUNTEER_PUSH_TOKEN_KEY);
        if (savedToken) {
          await unregisterVolunteerPushDevice(savedToken);
          await secureStorage.deleteItem(VOLUNTEER_PUSH_TOKEN_KEY);
        }
        setPushEnabled(false);
        return;
      }

      const existingPerm = await Notifications.getPermissionsAsync();
      let permStatus = existingPerm.status;
      if (permStatus !== Notifications.PermissionStatus.GRANTED) {
        const requested = await Notifications.requestPermissionsAsync();
        permStatus = requested.status;
      }
      if (permStatus !== Notifications.PermissionStatus.GRANTED) {
        Alert.alert(
          "Chưa cấp quyền thông báo",
          "Hãy cho phép thông báo để nhận phân công lô quyên góp mới từ tổ chức."
        );
        return;
      }

      const nativeToken = await Notifications.getDevicePushTokenAsync();
      const rawToken =
        typeof nativeToken.data === "string" ? nativeToken.data : String(nativeToken.data ?? "");
      const platform: MobilePlatform = Platform.OS === "android" ? "android" : "ios";
      const appVersion = Constants.expoConfig?.version ?? "1.0.0";

      await registerVolunteerPushDevice({
        token: rawToken,
        platform,
        provider: platform === "ios" ? "apns" : "fcm",
        app_version: appVersion,
        locale: "vi-VN"
      });
      await secureStorage.setItem(VOLUNTEER_PUSH_TOKEN_KEY, rawToken);
      setPushEnabled(true);
      Alert.alert("Đã bật thông báo TNV", "Thiết bị đã sẵn sàng nhận thông báo nhiệm vụ mới.");
    } catch (err) {
      Alert.alert(
        "Không thể đăng ký thông báo",
        err instanceof Error ? err.message : "Vui lòng thử lại trên thiết bị thật có FCM/APNs."
      );
    } finally {
      setPushBusy(false);
    }
  }, [pushBusy, pushEnabled]);

  const handleLogout = useCallback(() => {
    if (loggingOut) return;
    Alert.alert(
      "Đăng xuất Tình nguyện viên",
      "Phiên TNV và chia sẻ vị trí nhiệm vụ sẽ dừng ngay. Tài khoản Người mua của bạn không bị ảnh hưởng.",
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Đăng xuất TNV",
          style: "destructive",
          onPress: () => {
            setLoggingOut(true);
            void (async () => {
              try {
                await defaultVolunteerGpsTracker.stopAndClear();
                await stopNativeBackgroundGps();
                await logoutVolunteer();
              } finally {
                setLoggingOut(false);
                router.replace("/(volunteer)/login");
              }
            })();
          }
        }
      ]
    );
  }, [loggingOut, router]);

  if (loading && !profile) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.brand} />
        <Text style={styles.loadingText}>Đang kiểm tra phiên tình nguyện viên...</Text>
      </SafeAreaView>
    );
  }

  const isOnline = Boolean(profile?.active ?? profile?.is_active);
  const isTrackingGps = Boolean(gpsState.activeDonationId);
  const activeTasks = tasks.filter((t) => !isTaskCompletedForVolunteer(t));
  const completedTasks = tasks.filter((t) => isTaskCompletedForVolunteer(t));
  const visibleTasks = activeTab === "active" ? activeTasks : completedTasks;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadDashboard();
            }}
            tintColor={COLORS.brand}
          />
        }
      >
        {errorText ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errorText}</Text>
          </View>
        ) : null}

        {/* Thẻ hồ sơ TNV + Trạng thái trực ca Online / Offline */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarLetter}>
                {(profile?.full_name || profile?.email || "T").slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.heroName}>{profile?.full_name || "Tình nguyện viên MIO"}</Text>
              <Text style={styles.heroCharity}>
                {profile?.charity_name || "Tổ chức cộng đồng đối tác"}
              </Text>
              {profile?.email ? <Text style={styles.heroSub}>{profile.email}</Text> : null}
            </View>
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statPill}>
              <Text style={styles.statValue}>{profile?.runs ?? 0}</Text>
              <Text style={styles.statLabel}>Chuyến giao</Text>
            </View>
            <View style={styles.statPill}>
              <Text style={styles.statValue}>{(profile?.kg_collected ?? 0).toFixed(1)} kg</Text>
              <Text style={styles.statLabel}>Thực phẩm cứu</Text>
            </View>
            <View style={styles.statPill}>
              <Text style={styles.statValue}>★ {(profile?.rating ?? 5).toFixed(1)}</Text>
              <Text style={styles.statLabel}>Đánh giá</Text>
            </View>
          </View>

          <View style={styles.dutyToggleBox}>
            <View style={styles.flex}>
              <Text style={styles.dutyTitle}>
                {isOnline ? "Đang trực ca (Online)" : "Đang nghỉ ca (Offline)"}
              </Text>
              <Text style={styles.dutySub}>
                {isOnline
                  ? "Sẵn sàng nhận phân công lấy và phát thực phẩm hôm nay"
                  : "Tắt trực ca sẽ tự dừng chia sẻ vị trí nền và xóa tọa độ tạm"}
              </Text>
            </View>
            {dutyBusy ? (
              <ActivityIndicator size="small" color={COLORS.surface} />
            ) : (
              <Switch
                value={isOnline}
                onValueChange={(next) => void handleToggleDuty(next)}
                trackColor={{ false: "rgba(255,255,255,0.3)", true: COLORS.labelGreenBg }}
                thumbColor={isOnline ? COLORS.surface : "#E2E8F0"}
              />
            )}
          </View>
        </View>

        {/* Banner hàng đợi ảnh minh chứng ngoại tuyến */}
        {queuedPhotos.length > 0 ? (
          <View style={styles.queueBanner}>
            <View style={styles.flex}>
              <Text style={styles.queueTitle}>
                {queuedPhotos.length} ảnh minh chứng đang chờ đồng bộ
              </Text>
              <Text style={styles.queueSub}>
                Ảnh đã nén dưới 200 KB kèm thời gian & GPS đang lưu an toàn trong máy.
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={flushingQueue}
              onPress={() => void handleFlushQueue()}
              style={({ pressed }) => [
                styles.syncBtn,
                flushingQueue && styles.btnDisabled,
                pressed && styles.btnPressed
              ]}
            >
              {flushingQueue ? (
                <ActivityIndicator size="small" color={COLORS.surface} />
              ) : (
                <Text style={styles.syncBtnText}>Đồng bộ ngay</Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {/* Thẻ trạng thái GPS nền & Cam kết minh bạch quyền vị trí */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Vị trí nền & Quyền riêng tư</Text>
            <View
              style={[
                styles.gpsStatusPill,
                isTrackingGps ? styles.gpsStatusActive : styles.gpsStatusIdle
              ]}
            >
              <Text
                style={[
                  styles.gpsStatusText,
                  isTrackingGps ? styles.gpsStatusTextActive : styles.gpsStatusTextIdle
                ]}
              >
                {isTrackingGps ? "Đang bật theo nhiệm vụ" : "Đang tắt"}
              </Text>
            </View>
          </View>

          <Text style={styles.consentNotice}>
            Chỉ chạy khi bạn đang thực hiện nhiệm vụ nhận/giao thực phẩm và tự dừng ngay khi hoàn
            tất.
          </Text>

          {gpsState.lastSentAtMs ? (
            <Text style={styles.gpsMeta}>
              Cập nhật gần nhất:{" "}
              {new Date(gpsState.lastSentAtMs).toLocaleTimeString("vi-VN", {
                hour: "2-digit",
                minute: "2-digit"
              })}
            </Text>
          ) : null}

          <View style={styles.consentRow}>
            <View style={styles.flex}>
              <Text style={styles.consentLabel}>Cho phép chia sẻ vị trí khi làm nhiệm vụ</Text>
              <Text style={styles.consentHint}>
                Tắt nút này để rút đồng ý và xóa ngay vị trí trực tuyến trên máy chủ
              </Text>
            </View>
            {consentBusy ? (
              <ActivityIndicator size="small" color={COLORS.brand} />
            ) : (
              <Switch
                value={locationConsent}
                onValueChange={(next) => void handleToggleLocationConsent(next)}
                trackColor={{ false: COLORS.border, true: COLORS.brandLight }}
                thumbColor={locationConsent ? COLORS.brand : COLORS.textSubtle}
              />
            )}
          </View>
        </View>

        {/* Tabs: Nhiệm vụ hiện tại vs Lịch sử hoàn tất */}
        <View style={styles.tabBar}>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === "active" }}
            onPress={() => setActiveTab("active")}
            style={[styles.tabBtn, activeTab === "active" && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, activeTab === "active" && styles.tabTextActive]}>
              Nhiệm vụ hiện tại ({activeTasks.length})
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === "history" }}
            onPress={() => setActiveTab("history")}
            style={[styles.tabBtn, activeTab === "history" && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, activeTab === "history" && styles.tabTextActive]}>
              Lịch sử hoàn tất ({completedTasks.length})
            </Text>
          </Pressable>
        </View>

        {/* Danh sách nhiệm vụ */}
        <View style={styles.taskList}>
          {visibleTasks.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>
                {activeTab === "active"
                  ? "Chưa có nhiệm vụ đang mở"
                  : "Chưa có nhiệm vụ nào hoàn tất"}
              </Text>
              <Text style={styles.emptySub}>
                {activeTab === "active"
                  ? "Hãy bật trực ca Online để tổ chức phân công lô thực phẩm gần khu vực của bạn."
                  : "Các lô thực phẩm bạn đã nhận và phân phát xong sẽ lưu tại đây."}
              </Text>
            </View>
          ) : (
            visibleTasks.map((task) => {
              const badge = formatTaskStatus(task);
              const store = task.store ?? task.stores;
              return (
                <Pressable
                  key={`${task.id}-${task.stage ?? "task"}`}
                  accessibilityRole="button"
                  onPress={() =>
                    router.push(`/(volunteer)/task/${encodeURIComponent(task.id)}` as never)
                  }
                  style={({ pressed }) => [styles.taskCard, pressed && styles.btnPressed]}
                >
                  <View style={styles.taskHeaderRow}>
                    <View style={styles.codeRow}>
                      <Text style={styles.taskCode}>#{task.donation_code}</Text>
                      <View style={styles.stageTag}>
                        <Text style={styles.stageTagText}>{formatStageBadge(task.stage)}</Text>
                      </View>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.statusBadgeText, { color: badge.text }]}>
                        {badge.label}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.storeName}>
                    {store?.name || "Cửa hàng đối tác MIO"}
                  </Text>
                  {store?.address ? (
                    <Text style={styles.storeAddr} numberOfLines={2}>
                      📍 {store.address}
                    </Text>
                  ) : null}

                  <View style={styles.taskFooterRow}>
                    <Text style={styles.taskQty}>{formatQuantityAndWeight(task)}</Text>
                    <Text style={styles.openDetailText}>Chi tiết →</Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </View>

        {/* Thông báo đẩy TNV & Đăng xuất */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Thiết bị & Phiên Tình nguyện viên</Text>

          <Pressable
            accessibilityRole="button"
            disabled={pushBusy}
            onPress={() => void handleToggleVolunteerPush()}
            style={({ pressed }) => [
              styles.outlineBtn,
              pushEnabled && styles.outlineBtnActive,
              pushBusy && styles.btnDisabled,
              pressed && styles.btnPressed
            ]}
          >
            {pushBusy ? (
              <ActivityIndicator size="small" color={COLORS.brand} />
            ) : (
              <Text style={styles.outlineBtnText}>
                {pushEnabled
                  ? "✓ Đang bật thông báo nhiệm vụ TNV (Chạm để tắt)"
                  : "Bật thông báo đẩy cho nhiệm vụ TNV"}
              </Text>
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={loggingOut}
            onPress={handleLogout}
            style={({ pressed }) => [
              styles.logoutBtn,
              loggingOut && styles.btnDisabled,
              pressed && styles.btnPressed
            ]}
          >
            {loggingOut ? (
              <ActivityIndicator size="small" color={COLORS.danger} />
            ) : (
              <Text style={styles.logoutBtnText}>Đăng xuất TNV</Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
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
  loadingScreen: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.md,
    padding: SPACING.lg
  },
  loadingText: {
    color: COLORS.textMuted,
    fontSize: 14
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl
  },
  errorBanner: {
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: RADIUS.md,
    padding: SPACING.md
  },
  errorBannerText: {
    color: COLORS.danger,
    fontSize: 13,
    lineHeight: 18
  },
  heroCard: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    gap: SPACING.md
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center"
  },
  avatarLetter: {
    color: COLORS.surface,
    fontSize: 22,
    fontWeight: "800"
  },
  heroName: {
    color: COLORS.surface,
    fontSize: 18,
    fontWeight: "800"
  },
  heroCharity: {
    color: COLORS.brandLight,
    fontSize: 13,
    fontWeight: "700"
  },
  heroSub: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 12
  },
  statsRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  statPill: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: RADIUS.sm,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    alignItems: "center",
    gap: 2
  },
  statValue: {
    color: COLORS.surface,
    fontSize: 15,
    fontWeight: "800"
  },
  statLabel: {
    color: COLORS.brandLight,
    fontSize: 11
  },
  dutyToggleBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(19, 93, 54, 0.55)",
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.md
  },
  dutyTitle: {
    color: COLORS.surface,
    fontSize: 14,
    fontWeight: "700"
  },
  dutySub: {
    color: COLORS.brandLight,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16
  },
  queueBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: COLORS.accent,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.md
  },
  queueTitle: {
    color: COLORS.labelYellowText,
    fontSize: 14,
    fontWeight: "700"
  },
  queueSub: {
    color: COLORS.labelYellowText,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16
  },
  syncBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    minWidth: 110,
    alignItems: "center"
  },
  syncBtnText: {
    color: COLORS.surface,
    fontSize: 13,
    fontWeight: "700"
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  gpsStatusPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  gpsStatusActive: {
    backgroundColor: COLORS.labelGreenBg
  },
  gpsStatusIdle: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border
  },
  gpsStatusText: {
    fontSize: 11,
    fontWeight: "700"
  },
  gpsStatusTextActive: {
    color: COLORS.labelGreenText
  },
  gpsStatusTextIdle: {
    color: COLORS.textMuted
  },
  consentNotice: {
    backgroundColor: COLORS.brandLight,
    color: COLORS.brandDark,
    fontSize: 13,
    lineHeight: 18,
    padding: SPACING.md,
    borderRadius: RADIUS.sm,
    fontWeight: "600"
  },
  gpsMeta: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  consentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md
  },
  consentLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text
  },
  consentHint: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 4
  },
  tabBtn: {
    flex: 1,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.sm,
    alignItems: "center"
  },
  tabBtnActive: {
    backgroundColor: COLORS.brand
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  tabTextActive: {
    color: COLORS.surface,
    fontWeight: "700"
  },
  taskList: {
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
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
    textAlign: "center"
  },
  emptySub: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 19
  },
  taskCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.xs + 2
  },
  taskHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  codeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs
  },
  taskCode: {
    fontSize: 14,
    fontWeight: "800",
    color: COLORS.brandDark
  },
  stageTag: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  stageTagText: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  statusBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "700"
  },
  storeName: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: 2
  },
  storeAddr: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 18
  },
  taskFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: SPACING.xs,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border
  },
  taskQty: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.text
  },
  openDetailText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.brand
  },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
    alignItems: "center"
  },
  outlineBtnActive: {
    backgroundColor: COLORS.brandLight
  },
  outlineBtnText: {
    color: COLORS.brandDark,
    fontWeight: "700",
    fontSize: 14
  },
  logoutBtn: {
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center"
  },
  logoutBtnText: {
    color: COLORS.danger,
    fontWeight: "700",
    fontSize: 14
  },
  btnDisabled: {
    opacity: 0.6
  },
  btnPressed: {
    opacity: 0.85
  }
});
