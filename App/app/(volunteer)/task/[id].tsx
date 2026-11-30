import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import * as FileSystem from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Linking from "expo-linking";
import * as Location from "expo-location";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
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
import QRCode from "react-native-qrcode-svg";
import { MobileApiError } from "../../../src/services/apiClient";
import {
  compressImageToBudget,
  MAX_COMPLAINT_IMAGE_BYTES
} from "../../../src/services/complaintClient";
import { buildDirectionsUrl } from "../../../src/services/mapProvider";
import { secureStorage } from "../../../src/services/secureStorage";
import {
  defaultVolunteerGpsTracker,
  setVolunteerLocationConsent,
  startNativeBackgroundGps,
  stopNativeBackgroundGps,
  type VolunteerGpsPersistedState
} from "../../../src/services/volunteerBackgroundGps";
import {
  completeVolunteerStage,
  listVolunteerTasks,
  startVolunteerTask,
  verifyPickupCodeOrQr,
  type VolunteerPhotoContentType
} from "../../../src/services/volunteerClient";
import {
  enqueueProofPhoto,
  flushProofPhotoQueue,
  listQueuedProofPhotos
} from "../../../src/services/volunteerProofQueue";
import { COLORS, RADIUS, SPACING } from "../../../src/theme/tokens";
import type { MobilePlatform } from "../../../src/types/api";
import type {
  QueuedProofPhoto,
  VolunteerStage,
  VolunteerTaskItem
} from "../../../src/types/volunteer";

type RawTaskExtra = VolunteerTaskItem & {
  expires_at?: string | null;
  charity_profiles?: { name?: string | null; address?: string | null } | null;
  my_pickup?: { share?: number; done_at?: string | null } | null;
  my_distribute?: { share?: number; done_at?: string | null } | null;
  does_pickup?: boolean;
  does_distribute?: boolean;
};

const VOLUNTEER_CONSENT_STORAGE_KEY = "mio_vol_location_consent_v1";

async function getFileSizeBytes(uri: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(uri);
  if (info.exists && "size" in info && typeof info.size === "number") {
    return info.size;
  }
  return 0;
}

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

async function tryGetQuickGpsCoordinates(): Promise<{ lat?: number; lng?: number }> {
  try {
    let fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== "granted") {
      fg = await Location.requestForegroundPermissionsAsync();
    }
    if (fg.status !== "granted") {
      return {};
    }

    const locationPromise = Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced
    });
    const timeoutPromise = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), 5000);
    });

    const loc = await Promise.race([locationPromise, timeoutPromise]);
    if (
      loc &&
      typeof loc.coords?.latitude === "number" &&
      typeof loc.coords?.longitude === "number"
    ) {
      return {
        lat: loc.coords.latitude,
        lng: loc.coords.longitude
      };
    }
    return {};
  } catch {
    return {};
  }
}

function formatDeadline(iso: string | null | undefined): string {
  if (!iso) return "Theo khung giờ cửa hàng";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit"
  });
}

export default function VolunteerTaskDetailScreen(): React.JSX.Element {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const rawTaskId = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [task, setTask] = useState<RawTaskExtra | null>(null);
  const [selectedStage, setSelectedStage] = useState<VolunteerStage>("pickup");
  const [queuedPhotos, setQueuedPhotos] = useState<QueuedProofPhoto[]>([]);
  const [gpsState, setGpsState] = useState<VolunteerGpsPersistedState>({
    activeDonationId: null,
    lastSentAtMs: null,
    lastLat: null,
    lastLng: null
  });

  const [codeInput, setCodeInput] = useState("");
  const [pickupVerified, setPickupVerified] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const scanLockRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [startingRoute, setStartingRoute] = useState(false);
  const [capturingPhoto, setCapturingPhoto] = useState(false);
  const [flushingQueue, setFlushingQueue] = useState(false);
  const [completingStage, setCompletingStage] = useState<VolunteerStage | null>(null);
  const [uploadedSessionCount, setUploadedSessionCount] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadTaskDetail = useCallback(async () => {
    if (!rawTaskId) {
      setErrorText("Thiếu mã nhiệm vụ.");
      setLoading(false);
      return;
    }

    setErrorText(null);
    try {
      const [allTasks, currentGps] = await Promise.all([
        listVolunteerTasks(),
        defaultVolunteerGpsTracker.getState()
      ]);
      const matched =
        (allTasks.find(
          (item) => item.id === rawTaskId || item.donation_id === rawTaskId
        ) as RawTaskExtra | undefined) ?? null;

      setTask(matched);
      setGpsState(currentGps);

      if (matched) {
        if (matched.stage) {
          setSelectedStage(matched.stage);
        }
        const pendingForTask = await listQueuedProofPhotos(matched.id);
        setQueuedPhotos(pendingForTask);
      } else {
        setErrorText("Không tìm thấy nhiệm vụ này trong danh sách phân công của bạn.");
      }
    } catch (err) {
      if (err instanceof MobileApiError && (err.status === 401 || err.status === 403)) {
        router.replace("/(volunteer)/login");
        return;
      }
      setErrorText(
        err instanceof Error ? err.message : "Không thể tải chi tiết nhiệm vụ. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [rawTaskId, router]);

  useEffect(() => {
    void loadTaskDetail();
  }, [loadTaskDetail]);

  const handleOpenDirections = useCallback(
    async (lat: number | null | undefined, lng: number | null | undefined, label: string) => {
      if (typeof lat !== "number" || typeof lng !== "number") {
        Alert.alert(
          "Chưa có tọa độ bản đồ",
          "Địa điểm này chưa cập nhật tọa độ GPS. Vui lòng tra cứu theo địa chỉ hiển thị trên thẻ."
        );
        return;
      }
      try {
        const platform: MobilePlatform = Platform.OS === "ios" ? "ios" : "android";
        const url = buildDirectionsUrl({ latitude: lat, longitude: lng, label }, platform);
        await Linking.openURL(url);
      } catch (err) {
        Alert.alert(
          "Không mở được ứng dụng bản đồ",
          err instanceof Error ? err.message : "Vui lòng kiểm tra ứng dụng bản đồ trên thiết bị."
        );
      }
    },
    []
  );

  const executeStartTaskAndGps = useCallback(
    async (withBackgroundGps: boolean) => {
      if (!task || startingRoute) return;
      setStartingRoute(true);
      setErrorText(null);
      try {
        const donationId = task.donation_id || task.id;

        if (task.status === "accepted") {
          const started = await startVolunteerTask(task.id);
          setTask((prev) => (prev ? { ...prev, status: started.status } : prev));
        }

        if (withBackgroundGps) {
          const gpsRes = await startNativeBackgroundGps(donationId, defaultVolunteerGpsTracker);
          if (gpsRes.started && gpsRes.permissionGranted !== false) {
            await setVolunteerLocationConsent(true);
            await secureStorage.setItem(VOLUNTEER_CONSENT_STORAGE_KEY, "1");
          } else {
            Alert.alert(
              "Chưa bật vị trí chạy nền",
              "Nhiệm vụ đã chuyển sang Đang di chuyển, nhưng GPS nền chưa bật do thiếu quyền Vị trí Luôn cho phép (Always). Bạn có thể cấp quyền trong Cài đặt thiết bị."
            );
          }
        }

        setGpsState(await defaultVolunteerGpsTracker.getState());
      } catch (err) {
        setErrorText(
          err instanceof Error ? err.message : "Không thể bắt đầu di chuyển. Vui lòng thử lại."
        );
      } finally {
        setStartingRoute(false);
      }
    },
    [startingRoute, task]
  );

  const handlePressStartMoving = useCallback(async () => {
    if (!task || startingRoute) return;

    const [fgPerm, bgPerm, savedConsent] = await Promise.all([
      Location.getForegroundPermissionsAsync().catch(() => ({ status: "undetermined" })),
      Location.getBackgroundPermissionsAsync().catch(() => ({ status: "undetermined" })),
      secureStorage.getItem(VOLUNTEER_CONSENT_STORAGE_KEY)
    ]);

    // Chỉ bỏ qua hộp thoại minh bạch khi CẢ quyền hệ điều hành VÀ đồng ý trong ứng dụng đều đang bật
    if (fgPerm.status === "granted" && bgPerm.status === "granted" && savedConsent === "1") {
      await executeStartTaskAndGps(true);
      return;
    }

    Alert.alert(
      "Minh bạch chia sẻ vị trí nhiệm vụ",
      "MIO xin phép cập nhật vị trí nền (mỗi 60 giây hoặc 300m) để cửa hàng đóng gói kịp lúc và tổ chức theo dõi hành trình.\n\nVị trí CHỈ chạy khi bạn đang thực hiện nhiệm vụ nhận/giao thực phẩm và tự dừng ngay khi hoàn tất.",
      [
        {
          text: "Chỉ xuất phát (Không bật GPS)",
          style: "cancel",
          onPress: () => {
            void executeStartTaskAndGps(false);
          }
        },
        {
          text: "Đồng ý & Bắt đầu",
          onPress: () => {
            void executeStartTaskAndGps(true);
          }
        }
      ]
    );
  }, [executeStartTaskAndGps, startingRoute, task]);

  const handleManualVerifyCode = useCallback(() => {
    if (!task) return;
    if (!task.pickup_code) {
      Alert.alert("Chưa có mã nhận hàng", "Cửa hàng hoặc tổ chức chưa cấp mã nhận 6 ký tự cho lô này.");
      return;
    }
    const matched = verifyPickupCodeOrQr(codeInput, task.pickup_code);
    if (matched) {
      setPickupVerified(true);
      setScannerOpen(false);
      setVerifyFeedback({
        ok: true,
        text: "Đã xác minh mã nhận hàng khớp chính xác với lô quyên góp!"
      });
    } else {
      setPickupVerified(false);
      setVerifyFeedback({
        ok: false,
        text: "Mã 6 ký tự không khớp với lô quyên góp này. Vui lòng kiểm tra lại."
      });
    }
  }, [codeInput, task]);

  const handleOpenQrScanner = useCallback(async () => {
    if (!task?.pickup_code) {
      Alert.alert("Chưa có mã nhận hàng", "Lô quyên góp này chưa có mã nhận để đối chiếu QR.");
      return;
    }
    setVerifyFeedback(null);
    scanLockRef.current = false;

    if (!cameraPermission?.granted) {
      const requested = await requestCameraPermission();
      if (!requested.granted) {
        Alert.alert("Cần quyền Camera", "Vui lòng cấp quyền camera để quét mã QR tại cửa hàng.");
        return;
      }
    }
    setScannerOpen(true);
  }, [cameraPermission?.granted, requestCameraPermission, task?.pickup_code]);

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (scanLockRef.current || !task?.pickup_code) return;
      scanLockRef.current = true;

      const matched = verifyPickupCodeOrQr(result.data, task.pickup_code);
      if (matched) {
        setPickupVerified(true);
        setScannerOpen(false);
        setVerifyFeedback({
          ok: true,
          text: "Quét QR thành công · Mã nhận hàng hợp lệ!"
        });
      } else {
        setPickupVerified(false);
        setScannerOpen(false);
        setVerifyFeedback({
          ok: false,
          text: "Mã QR vừa quét không khớp với lô quyên góp này. Vui lòng quét lại hoặc nhập mã 6 ký tự."
        });
      }
    },
    [task?.pickup_code]
  );

  const handleCaptureProofPhoto = useCallback(
    async (stage: VolunteerStage) => {
      if (!task || capturingPhoto) return;
      setErrorText(null);

      const camPerm = await ImagePicker.requestCameraPermissionsAsync();
      if (!camPerm.granted) {
        Alert.alert(
          "Cần quyền Camera",
          "Vui lòng cấp quyền camera để chụp ảnh minh chứng bàn giao thực phẩm."
        );
        return;
      }

      const shot = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.9
      });
      if (shot.canceled || !shot.assets.length) {
        return;
      }

      const asset = shot.assets[0];
      if (!asset) return;

      setCapturingPhoto(true);
      try {
        const takenAt = new Date().toISOString();
        const [coords, initialBytes] = await Promise.all([
          tryGetQuickGpsCoordinates(),
          typeof asset.fileSize === "number" && asset.fileSize > 0
            ? Promise.resolve(asset.fileSize)
            : getFileSizeBytes(asset.uri)
        ]);

        const compressed = await compressImageToBudget(
          {
            uri: asset.uri,
            width: asset.width,
            height: asset.height,
            sizeBytes: initialBytes > 0 ? initialBytes : undefined,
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

        await enqueueProofPhoto({
          taskId: task.id,
          stage,
          localUri: compressed.uri,
          contentType: compressed.contentType,
          takenAt,
          lat: coords.lat,
          lng: coords.lng
        });

        const flushRes = await flushProofPhotoQueue(uploadProofPhotoBinary);
        const pendingForTask = await listQueuedProofPhotos(task.id);
        setQueuedPhotos(pendingForTask);

        if (flushRes.uploaded > 0) {
          setUploadedSessionCount((prev) => prev + flushRes.uploaded);
        }
        if (pendingForTask.length > 0) {
          Alert.alert(
            "Đã lưu vào hàng đợi ngoại tuyến",
            "Kết nối mạng đang yếu. Ảnh minh chứng (< 200 KB) kèm thời gian & GPS đã lưu an toàn với trạng thái 'Chờ đồng bộ khi có mạng'."
          );
        }
      } catch (err) {
        setErrorText(
          err instanceof Error
            ? err.message
            : "Không thể xử lý ảnh minh chứng. Vui lòng chụp lại."
        );
      } finally {
        setCapturingPhoto(false);
      }
    },
    [capturingPhoto, task]
  );

  const handleFlushTaskQueue = useCallback(async () => {
    if (!task || flushingQueue) return;
    setFlushingQueue(true);
    try {
      const res = await flushProofPhotoQueue(uploadProofPhotoBinary);
      const pendingForTask = await listQueuedProofPhotos(task.id);
      setQueuedPhotos(pendingForTask);
      if (res.uploaded > 0) {
        setUploadedSessionCount((prev) => prev + res.uploaded);
      }
    } finally {
      setFlushingQueue(false);
    }
  }, [flushingQueue, task]);

  const handleCompleteStage = useCallback(
    async (stage: VolunteerStage) => {
      if (!task || completingStage) return;
      setCompletingStage(stage);
      setErrorText(null);
      try {
        // Đồng bộ hàng đợi ảnh minh chứng trước khi xác nhận hoàn tất giai đoạn
        const pendingBefore = await listQueuedProofPhotos(task.id);
        if (pendingBefore.length > 0) {
          await flushProofPhotoQueue(uploadProofPhotoBinary);
          const stillPending = await listQueuedProofPhotos(task.id);
          setQueuedPhotos(stillPending);
          if (stillPending.some((p) => p.stage === stage)) {
            setErrorText(
              "Còn ảnh minh chứng đang chờ đồng bộ khi có mạng. Vui lòng kết nối mạng và bấm 'Đồng bộ ngay' trước khi hoàn tất."
            );
            return;
          }
        }

        await completeVolunteerStage(task.id, stage);

        // CRITICAL: Dừng ngay Background GPS và xóa live_locations trên máy chủ ngay khi hoàn tất giai đoạn!
        await defaultVolunteerGpsTracker.stopAndClear();
        await stopNativeBackgroundGps();
        setGpsState(await defaultVolunteerGpsTracker.getState());

        await loadTaskDetail();
        Alert.alert(
          stage === "pickup" ? "Đã hoàn tất lấy hàng" : "Đã hoàn tất phân phát",
          stage === "pickup"
            ? "Cảm ơn bạn! Chia sẻ vị trí nền đã tự dừng và thông tin đã gửi tới tổ chức."
            : "Nhiệm vụ phân phát thực phẩm đã hoàn tất. Chia sẻ vị trí nền đã tắt và xóa tọa độ trực tuyến."
        );
      } catch (err) {
        setErrorText(
          err instanceof Error
            ? err.message
            : "Không thể hoàn tất giai đoạn này. Hãy kiểm tra bạn đã chụp đủ ảnh minh chứng."
        );
      } finally {
        setCompletingStage(null);
      }
    },
    [completingStage, loadTaskDetail, task]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.centerScreen}>
        <ActivityIndicator size="large" color={COLORS.brand} />
        <Text style={styles.mutedText}>Đang tải chi tiết nhiệm vụ...</Text>
      </SafeAreaView>
    );
  }

  if (!task) {
    return (
      <SafeAreaView style={styles.centerScreen}>
        <Text style={styles.emptyTitle}>
          {errorText || "Không tìm thấy thông tin nhiệm vụ."}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>Quay lại danh sách</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const store = task.store ?? task.stores;
  const destinationAddr =
    task.destination_address ||
    task.charity_profiles?.address ||
    task.charity_profiles?.name ||
    "Điểm tiếp nhận của tổ chức từ thiện";
  const deadlineText = formatDeadline(task.pickup_deadline ?? task.expires_at);
  const donationId = task.donation_id || task.id;
  const isTrackingThisTask = gpsState.activeDonationId === donationId;
  const pickupDone = Boolean(task.my_pickup?.done_at || (task.done_at && task.stage === "pickup"));
  const distributeDone = Boolean(
    task.my_distribute?.done_at || (task.done_at && task.stage === "distribute")
  );
  const totalPhotosCount = (task.photos_count ?? 0) + uploadedSessionCount;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadTaskDetail();
            }}
            tintColor={COLORS.brand}
          />
        }
        keyboardShouldPersistTaps="handled"
      >
        {errorText ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        {/* Thông tin lô quyên góp & Chỉ đường */}
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.donationCode}>Lô #{task.donation_code}</Text>
              <Text style={styles.taskTitle}>
                {task.title || "Thực phẩm quyên góp cộng đồng"}
              </Text>
            </View>
            <View
              style={[
                styles.statusPill,
                isTrackingThisTask ? styles.statusPillGreen : styles.statusPillNeutral
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  isTrackingThisTask ? styles.statusPillTextGreen : styles.statusPillTextNeutral
                ]}
              >
                {isTrackingThisTask ? "GPS đang bật" : task.status.toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.metaGrid}>
            <View style={styles.metaTile}>
              <Text style={styles.metaLabel}>Số lượng / Khối lượng</Text>
              <Text style={styles.metaValue}>
                {task.quantity ? `${task.quantity} ${task.unit || "suất"}` : "Theo gói"}
                {task.weight_kg ? ` · ${task.weight_kg} kg` : ""}
              </Text>
            </View>
            <View style={styles.metaTile}>
              <Text style={styles.metaLabel}>Hạn lấy hàng</Text>
              <Text style={styles.metaValue}>{deadlineText}</Text>
            </View>
          </View>

          <View style={styles.placeBox}>
            <Text style={styles.placeHeading}>Điểm lấy hàng (Cửa hàng)</Text>
            <Text style={styles.placeName}>{store?.name || "Cửa hàng đối tác MIO"}</Text>
            {store?.address ? <Text style={styles.placeAddr}>{store.address}</Text> : null}
            {store?.phone ? <Text style={styles.placePhone}>Hotline: {store.phone}</Text> : null}

            <Pressable
              accessibilityRole="button"
              onPress={() =>
                void handleOpenDirections(
                  store?.latitude,
                  store?.longitude,
                  store?.name || "Cửa hàng MIO"
                )
              }
              style={({ pressed }) => [styles.directionsBtn, pressed && styles.btnPressed]}
            >
              <Text style={styles.directionsBtnText}>🗺️ Chỉ đường đến cửa hàng</Text>
            </Pressable>
          </View>

          <View style={styles.placeBox}>
            <Text style={styles.placeHeading}>Điểm phân phát / Tiếp nhận</Text>
            <Text style={styles.placeAddr}>{destinationAddr}</Text>
            {typeof task.destination_lat === "number" &&
            typeof task.destination_lng === "number" ? (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  void handleOpenDirections(
                    task.destination_lat,
                    task.destination_lng,
                    destinationAddr
                  )
                }
                style={({ pressed }) => [styles.directionsBtn, pressed && styles.btnPressed]}
              >
                <Text style={styles.directionsBtnText}>🗺️ Chỉ đường điểm phân phát</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Bước 1: Bắt đầu di chuyển & Chia sẻ vị trí nền */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>1. Xuất phát & Chia sẻ vị trí hành trình</Text>
          <Text style={styles.mutedText}>
            Bấm xuất phát để báo cửa hàng chuẩn bị sẵn gói hàng và kích hoạt cập nhật vị trí tiết
            kiệm pin (tự tắt ngay khi bạn hoàn tất nhiệm vụ).
          </Text>

          {!pickupDone && (task.status === "accepted" || !isTrackingThisTask) ? (
            <Pressable
              accessibilityRole="button"
              disabled={startingRoute}
              onPress={() => void handlePressStartMoving()}
              style={({ pressed }) => [
                styles.primaryBtn,
                startingRoute && styles.btnDisabled,
                pressed && styles.btnPressed
              ]}
            >
              {startingRoute ? (
                <ActivityIndicator size="small" color={COLORS.surface} />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {task.status === "accepted"
                    ? "Bắt đầu di chuyển"
                    : "Bật chia sẻ vị trí nhiệm vụ"}
                </Text>
              )}
            </Pressable>
          ) : (
            <View style={styles.verifiedBanner}>
              <Text style={styles.verifiedBannerText}>
                {pickupDone
                  ? "✓ Đã hoàn tất chặng lấy hàng tại cửa hàng"
                  : "✓ Đang trên đường đến cửa hàng · Vị trí nhiệm vụ đang hoạt động"}
              </Text>
            </View>
          )}
        </View>

        {/* Bước 2: Mã bàn giao & QR cho cửa hàng xác nhận + Đối chiếu nhận hàng */}
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.sectionTitle}>2. Bàn giao tại cửa hàng (Mã 6 ký tự / QR)</Text>
            {pickupVerified ? (
              <View style={styles.statusPillGreen}>
                <Text style={styles.statusPillTextGreen}>✓ Đã xác minh</Text>
              </View>
            ) : null}
          </View>

          {task.pickup_code ? (
            <View
              style={{
                alignItems: "center",
                backgroundColor: COLORS.brandLight,
                borderRadius: RADIUS.md,
                padding: SPACING.md,
                gap: SPACING.sm
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "700", color: COLORS.brandDark }}>
                Đưa mã bàn giao này cho cửa hàng quét hoặc nhập xác nhận
              </Text>
              <View
                style={{
                  backgroundColor: COLORS.surface,
                  padding: SPACING.md,
                  borderRadius: RADIUS.md
                }}
              >
                <QRCode
                  value={JSON.stringify({
                    donation_id: task.donation_id || task.id,
                    donation_code: task.donation_code,
                    pickup_code: task.pickup_code
                  })}
                  size={152}
                />
              </View>
              <Text
                selectable
                style={{
                  fontSize: 26,
                  fontWeight: "800",
                  letterSpacing: 6,
                  color: COLORS.text
                }}
              >
                {task.pickup_code}
              </Text>
            </View>
          ) : null}

          <Text style={styles.mutedText}>
            Hoặc nhập / quét mã QR trên phiếu bàn giao để đối chiếu khớp mã lô quyên góp.
          </Text>

          <View style={styles.verifyRow}>
            <TextInput
              value={codeInput}
              onChangeText={(val) =>
                setCodeInput(val.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))
              }
              placeholder="VD: AB12CD"
              placeholderTextColor={COLORS.textSubtle}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={6}
              style={styles.codeInput}
            />
            <Pressable
              accessibilityRole="button"
              onPress={handleManualVerifyCode}
              style={({ pressed }) => [styles.verifyBtn, pressed && styles.btnPressed]}
            >
              <Text style={styles.verifyBtnText}>Xác minh mã</Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              scannerOpen ? setScannerOpen(false) : void handleOpenQrScanner()
            }
            style={({ pressed }) => [styles.outlineBtn, pressed && styles.btnPressed]}
          >
            <Text style={styles.outlineBtnText}>
              {scannerOpen ? "Đóng máy quét QR" : "📷 Quét mã QR nhận hàng bằng Camera"}
            </Text>
          </Pressable>

          {scannerOpen ? (
            <View style={styles.cameraContainer}>
              <CameraView
                style={styles.cameraView}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={handleBarcodeScanned}
              />
              <View style={styles.cameraOverlayHint}>
                <Text style={styles.cameraOverlayText}>
                  Hướng khung hình vào mã QR bàn giao của cửa hàng
                </Text>
              </View>
            </View>
          ) : null}

          {verifyFeedback ? (
            <View style={verifyFeedback.ok ? styles.verifiedBanner : styles.errorCard}>
              <Text style={verifyFeedback.ok ? styles.verifiedBannerText : styles.errorText}>
                {verifyFeedback.text}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Bước 3: Chụp ảnh minh chứng (< 200 KB + ISO + GPS + Offline Queue) */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>3. Ảnh minh chứng bàn giao (≤ 200 KB)</Text>
          <Text style={styles.mutedText}>
            Ảnh chụp tự động gắn thời gian chụp, tọa độ GPS và nén dưới 200 KB. Nếu mất sóng, ảnh tự
            lưu vào hàng đợi để đồng bộ sau.
          </Text>

          <View style={styles.stageSwitch}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: selectedStage === "pickup" }}
              onPress={() => setSelectedStage("pickup")}
              style={[
                styles.stageTab,
                selectedStage === "pickup" && styles.stageTabActive
              ]}
            >
              <Text
                style={[
                  styles.stageTabText,
                  selectedStage === "pickup" && styles.stageTabTextActive
                ]}
              >
                Ảnh lấy hàng (Pickup)
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: selectedStage === "distribute" }}
              onPress={() => setSelectedStage("distribute")}
              style={[
                styles.stageTab,
                selectedStage === "distribute" && styles.stageTabActive
              ]}
            >
              <Text
                style={[
                  styles.stageTabText,
                  selectedStage === "distribute" && styles.stageTabTextActive
                ]}
              >
                Ảnh phân phát (Distribute)
              </Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={capturingPhoto}
            onPress={() => void handleCaptureProofPhoto(selectedStage)}
            style={({ pressed }) => [
              styles.outlineBtn,
              capturingPhoto && styles.btnDisabled,
              pressed && styles.btnPressed
            ]}
          >
            {capturingPhoto ? (
              <View style={styles.inlineLoading}>
                <ActivityIndicator size="small" color={COLORS.brand} />
                <Text style={styles.outlineBtnText}>Đang nén ≤ 200 KB & tải lên...</Text>
              </View>
            ) : (
              <Text style={styles.outlineBtnText}>
                📸 Chụp ảnh {selectedStage === "pickup" ? "lấy hàng" : "phân phát"}
              </Text>
            )}
          </Pressable>

          <Text style={styles.photoSummary}>
            Đã gửi lên máy chủ: {totalPhotosCount} ảnh · Hàng đợi ngoại tuyến: {queuedPhotos.length}{" "}
            ảnh
          </Text>

          {queuedPhotos.length > 0 ? (
            <View style={styles.queueSection}>
              <View style={styles.headerRow}>
                <View style={styles.pendingOfflineBadge}>
                  <Text style={styles.pendingOfflineBadgeText}>Chờ đồng bộ khi có mạng</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={flushingQueue}
                  onPress={() => void handleFlushTaskQueue()}
                >
                  <Text style={styles.syncLinkText}>
                    {flushingQueue ? "Đang đồng bộ..." : "Đồng bộ ngay"}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.thumbRow}>
                {queuedPhotos.map((item) => (
                  <View key={item.id} style={styles.thumbCard}>
                    <Image source={{ uri: item.localUri }} style={styles.thumbImage} />
                    <View style={styles.thumbStageOverlay}>
                      <Text style={styles.thumbStageText}>
                        {item.stage === "pickup" ? "Lấy hàng" : "Phân phát"}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </View>

        {/* Bước 4: Hoàn tất lấy hàng & Hoàn tất phân phát */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>4. Xác nhận hoàn tất giai đoạn</Text>
          <Text style={styles.mutedText}>
            Khi hoàn tất, ứng dụng sẽ dừng ngay Background GPS và xóa vị trí trực tuyến để bảo vệ
            pin & quyền riêng tư của bạn.
          </Text>

          <Pressable
            accessibilityRole="button"
            disabled={completingStage !== null || pickupDone}
            onPress={() => void handleCompleteStage("pickup")}
            style={({ pressed }) => [
              styles.primaryBtn,
              (completingStage !== null || pickupDone) && styles.btnDisabled,
              pressed && styles.btnPressed
            ]}
          >
            {completingStage === "pickup" ? (
              <ActivityIndicator size="small" color={COLORS.surface} />
            ) : (
              <Text style={styles.primaryBtnText}>
                {pickupDone ? "✓ Đã hoàn tất lấy hàng" : "Hoàn tất lấy hàng"}
              </Text>
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={completingStage !== null || distributeDone}
            onPress={() => void handleCompleteStage("distribute")}
            style={({ pressed }) => [
              styles.distributeBtn,
              (completingStage !== null || distributeDone) && styles.btnDisabled,
              pressed && styles.btnPressed
            ]}
          >
            {completingStage === "distribute" ? (
              <ActivityIndicator size="small" color={COLORS.surface} />
            ) : (
              <Text style={styles.primaryBtnText}>
                {distributeDone ? "✓ Đã hoàn tất phân phát" : "Hoàn tất phân phát"}
              </Text>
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
  centerScreen: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
    gap: SPACING.md
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  donationCode: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.brand
  },
  taskTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text,
    marginTop: 2
  },
  statusPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  statusPillGreen: {
    backgroundColor: COLORS.labelGreenBg,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  statusPillNeutral: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "700"
  },
  statusPillTextGreen: {
    color: COLORS.labelGreenText,
    fontSize: 11,
    fontWeight: "700"
  },
  statusPillTextNeutral: {
    color: COLORS.textMuted
  },
  metaGrid: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  metaTile: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 2
  },
  metaLabel: {
    fontSize: 11,
    color: COLORS.textMuted
  },
  metaValue: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text
  },
  placeBox: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4
  },
  placeHeading: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.textMuted,
    textTransform: "uppercase"
  },
  placeName: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  placeAddr: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 18
  },
  placePhone: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.brandDark
  },
  directionsBtn: {
    marginTop: SPACING.xs,
    alignSelf: "flex-start",
    backgroundColor: COLORS.brandLight,
    borderWidth: 1,
    borderColor: COLORS.brand,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.sm
  },
  directionsBtnText: {
    color: COLORS.brandDark,
    fontSize: 13,
    fontWeight: "700"
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
    flex: 1
  },
  mutedText: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 18
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
    textAlign: "center"
  },
  errorCard: {
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: RADIUS.sm,
    padding: SPACING.md
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    lineHeight: 18
  },
  verifiedBanner: {
    backgroundColor: COLORS.labelGreenBg,
    borderRadius: RADIUS.sm,
    padding: SPACING.md
  },
  verifiedBannerText: {
    color: COLORS.labelGreenText,
    fontSize: 13,
    fontWeight: "700"
  },
  verifyRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  codeInput: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 3,
    color: COLORS.text
  },
  verifyBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center"
  },
  verifyBtnText: {
    color: COLORS.surface,
    fontWeight: "700",
    fontSize: 14
  },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
    alignItems: "center",
    justifyContent: "center"
  },
  outlineBtnText: {
    color: COLORS.brandDark,
    fontSize: 14,
    fontWeight: "700"
  },
  inlineLoading: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  cameraContainer: {
    height: 240,
    borderRadius: RADIUS.md,
    overflow: "hidden",
    backgroundColor: "#000000",
    position: "relative"
  },
  cameraView: {
    width: "100%",
    height: "100%"
  },
  cameraOverlayHint: {
    position: "absolute",
    bottom: 8,
    left: 8,
    right: 8,
    backgroundColor: "rgba(15, 23, 42, 0.78)",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: RADIUS.sm,
    alignItems: "center"
  },
  cameraOverlayText: {
    color: COLORS.surface,
    fontSize: 12,
    fontWeight: "600"
  },
  stageSwitch: {
    flexDirection: "row",
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 4
  },
  stageTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    alignItems: "center"
  },
  stageTabActive: {
    backgroundColor: COLORS.brandLight,
    borderWidth: 1,
    borderColor: COLORS.brand
  },
  stageTabText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  stageTabTextActive: {
    color: COLORS.brandDark,
    fontWeight: "700"
  },
  photoSummary: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: "600"
  },
  queueSection: {
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: COLORS.accent,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
    gap: SPACING.sm
  },
  pendingOfflineBadge: {
    backgroundColor: COLORS.labelYellowBg,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  pendingOfflineBadgeText: {
    color: COLORS.labelYellowText,
    fontSize: 12,
    fontWeight: "700"
  },
  syncLinkText: {
    color: COLORS.brandDark,
    fontSize: 13,
    fontWeight: "700"
  },
  thumbRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm
  },
  thumbCard: {
    width: 84,
    height: 84,
    borderRadius: RADIUS.sm,
    overflow: "hidden",
    backgroundColor: COLORS.border,
    position: "relative"
  },
  thumbImage: {
    width: "100%",
    height: "100%"
  },
  thumbStageOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(15, 23, 42, 0.75)",
    paddingVertical: 2,
    alignItems: "center"
  },
  thumbStageText: {
    color: COLORS.surface,
    fontSize: 10,
    fontWeight: "700"
  },
  primaryBtn: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    paddingHorizontal: SPACING.lg,
    alignItems: "center",
    justifyContent: "center"
  },
  distributeBtn: {
    backgroundColor: COLORS.brandDark,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    paddingHorizontal: SPACING.lg,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryBtnText: {
    color: COLORS.surface,
    fontSize: 15,
    fontWeight: "700"
  },
  btnDisabled: {
    opacity: 0.55
  },
  btnPressed: {
    opacity: 0.85
  }
});
