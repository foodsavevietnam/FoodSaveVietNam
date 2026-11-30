import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import * as FileSystem from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View
} from "react-native";
import { FreshnessBadge } from "../../src/components/FreshnessBadge";
import { useAuth } from "../../src/context/AuthContext";
import {
  compressImageToBudget,
  MAX_COMPLAINT_IMAGE_BYTES
} from "../../src/services/complaintClient";
import {
  createPartnerProduct,
  listPartnerProducts,
  requestProductImageUploadUrl,
  updatePartnerProduct,
  type PartnerImageContentType
} from "../../src/services/partnerClient";
import { COLORS, formatVnd, RADIUS, SPACING } from "../../src/theme/tokens";
import type { ProductItem } from "../../src/types/api";
import type { FoodGroup } from "../../src/types/partner";
import { isPartnerRoleAllowed, PartnerRoleGate } from "./_layout";

const CATEGORY_PRESETS = ["Cơm hộp", "Bánh ngọt", "Rau củ quả", "Đồ đóng gói", "Đồ uống"] as const;

const FOOD_GROUP_OPTIONS: ReadonlyArray<{ key: FoodGroup; label: string; hint: string }> = [
  { key: "cooked", label: "Món chín", hint: "Cơm, bún, bánh tươi trong ngày" },
  { key: "fresh", label: "Thực phẩm tươi", hint: "Rau củ, trái cây, thịt cá mát" },
  { key: "packaged", label: "Đóng gói", hint: "Sữa, bánh kẹo, đồ hộp có mã vạch" }
];

type ProductWithOptionalMeta = ProductItem & {
  is_active?: boolean;
  food_group?: FoodGroup;
  metadata?: Record<string, unknown>;
};

async function getFileSizeBytes(uri: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(uri);
  if (info.exists && "size" in info && typeof info.size === "number") {
    return info.size;
  }
  return 0;
}

async function uploadProductImageViaPut(
  signedUrl: string,
  localUri: string,
  contentType: PartnerImageContentType
): Promise<void> {
  const localRes = await fetch(localUri);
  const blob = await localRes.blob();
  const putRes = await fetch(signedUrl, {
    method: "PUT",
    headers: {
      "Content-Type": contentType
    },
    body: blob
  });
  if (!putRes.ok) {
    throw new Error(`Tải ảnh sản phẩm lên kho lưu trữ thất bại (HTTP ${putRes.status}).`);
  }
}

function formatExpiryText(iso: string | null | undefined): string {
  if (!iso) return "Chưa đặt hạn";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const diffHours = (ms - Date.now()) / 3_600_000;
  if (diffHours <= 0) return "Đã hết hạn";
  if (diffHours < 24) {
    return `Còn ~${Math.max(1, Math.round(diffHours))} giờ`;
  }
  return `Hạn ${new Date(ms).toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  })}`;
}

function computeRemainingHoursString(iso: string | null | undefined): string {
  if (!iso) return "6";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "6";
  const hours = Math.max(1, Math.round((ms - Date.now()) / 3_600_000));
  return String(hours);
}

export default function PartnerProductsCounterScreen(): React.JSX.Element {
  const { user, isAuthenticated } = useAuth();
  const authorized = isAuthenticated && isPartnerRoleAllowed(user);

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [products, setProducts] = useState<ProductWithOptionalMeta[]>([]);
  const [activeMap, setActiveMap] = useState<Record<string, boolean>>({});
  const [barcodeMemoryMap, setBarcodeMemoryMap] = useState<Record<string, string>>({});
  const [foodGroupMemoryMap, setFoodGroupMemoryMap] = useState<Record<string, FoodGroup>>({});

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Modal Thêm / Sửa sản phẩm
  const [modalVisible, setModalVisible] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductWithOptionalMeta | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [categoryInput, setCategoryInput] = useState("Cơm hộp");
  const [foodGroup, setFoodGroup] = useState<FoodGroup>("cooked");
  const [originalPriceInput, setOriginalPriceInput] = useState("");
  const [stockInput, setStockInput] = useState("5");
  const [hoursValidInput, setHoursValidInput] = useState("6");
  const [barcode, setBarcode] = useState("");
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const barcodeLockRef = useRef(false);

  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [uploadedPublicUrl, setUploadedPublicUrl] = useState<string | null>(null);
  const [compressedKb, setCompressedKb] = useState<number | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    if (!authorized) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setErrorText(null);
    try {
      const list = (await listPartnerProducts()) as ProductWithOptionalMeta[];
      setProducts(list);
      setActiveMap((prev) => {
        const next: Record<string, boolean> = { ...prev };
        for (const item of list) {
          if (typeof item.is_active === "boolean") {
            next[item.id] = item.is_active;
          } else if (next[item.id] === undefined) {
            next[item.id] = true;
          }
        }
        return next;
      });
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : "Không thể tải danh sách sản phẩm tại quầy."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authorized]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const handleQuickAdjustStock = useCallback(
    async (item: ProductWithOptionalMeta, delta: number) => {
      if (busyProductId) return;
      const nextStock = Math.max(0, item.quantity_available + delta);
      if (nextStock === item.quantity_available) return;

      setBusyProductId(item.id);
      setErrorText(null);
      try {
        const updated = await updatePartnerProduct(item.id, { stock_quantity: nextStock });
        setProducts((prev) =>
          prev.map((p) =>
            p.id === item.id ? { ...p, quantity_available: updated.quantity_available } : p
          )
        );
      } catch (err) {
        setErrorText(
          err instanceof Error ? err.message : "Không thể cập nhật tồn kho nhanh."
        );
      } finally {
        setBusyProductId(null);
      }
    },
    [busyProductId]
  );

  const handleToggleProductActive = useCallback(
    async (item: ProductWithOptionalMeta, nextActive: boolean) => {
      if (busyProductId) return;
      setBusyProductId(item.id);
      setErrorText(null);
      try {
        await updatePartnerProduct(item.id, { is_active: nextActive });
        setActiveMap((prev) => ({ ...prev, [item.id]: nextActive }));
      } catch (err) {
        setErrorText(
          err instanceof Error ? err.message : "Không thể đổi trạng thái mở bán sản phẩm."
        );
      } finally {
        setBusyProductId(null);
      }
    },
    [busyProductId]
  );

  const openCreateModal = useCallback(() => {
    setEditingProduct(null);
    setNameInput("");
    setCategoryInput("Cơm hộp");
    setFoodGroup("cooked");
    setOriginalPriceInput("");
    setStockInput("5");
    setHoursValidInput("6");
    setBarcode("");
    setBarcodeScannerOpen(false);
    setImagePreviewUrl(null);
    setUploadedPublicUrl(null);
    setCompressedKb(null);
    setModalError(null);
    setModalVisible(true);
  }, []);

  const openEditModal = useCallback(
    (item: ProductWithOptionalMeta) => {
      const existingBarcode =
        (typeof item.metadata?.barcode === "string" && item.metadata.barcode) ||
        barcodeMemoryMap[item.id] ||
        "";
      const existingGroup = item.food_group ?? foodGroupMemoryMap[item.id] ?? "cooked";

      setEditingProduct(item);
      setNameInput(item.name);
      setCategoryInput(item.category || "Cơm hộp");
      setFoodGroup(existingGroup);
      setOriginalPriceInput(String(item.original_price_cents));
      setStockInput(String(item.quantity_available));
      setHoursValidInput(computeRemainingHoursString(item.expires_at));
      setBarcode(existingBarcode);
      setBarcodeScannerOpen(false);
      setImagePreviewUrl(item.image_url ?? null);
      setUploadedPublicUrl(item.image_url ?? null);
      setCompressedKb(null);
      setModalError(null);
      setModalVisible(true);
    },
    [barcodeMemoryMap, foodGroupMemoryMap]
  );

  const handlePickAndUploadImage = useCallback(
    async (source: "camera" | "gallery") => {
      if (uploadingImage || savingProduct) return;
      setModalError(null);

      try {
        if (source === "camera") {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            Alert.alert("Cần quyền Camera", "Vui lòng cấp quyền camera để chụp ảnh món tại quầy.");
            return;
          }
        } else {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            Alert.alert("Cần quyền Thư viện ảnh", "Vui lòng cấp quyền để chọn ảnh sản phẩm.");
            return;
          }
        }

        const picked =
          source === "camera"
            ? await ImagePicker.launchCameraAsync({
                mediaTypes: ["images"],
                quality: 0.9
              })
            : await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ["images"],
                allowsMultipleSelection: false,
                quality: 0.9
              });

        if (picked.canceled || !picked.assets.length) return;
        const asset = picked.assets[0];
        if (!asset) return;

        setUploadingImage(true);

        const initialBytes =
          typeof asset.fileSize === "number" && asset.fileSize > 0
            ? asset.fileSize
            : await getFileSizeBytes(asset.uri);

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

        const contentType: PartnerImageContentType = compressed.contentType;
        const uploadMeta = await requestProductImageUploadUrl(contentType);
        await uploadProductImageViaPut(uploadMeta.signed_url, compressed.uri, contentType);

        setImagePreviewUrl(compressed.uri);
        setUploadedPublicUrl(uploadMeta.public_url);
        setCompressedKb(Math.max(1, Math.round(compressed.sizeBytes / 1024)));
      } catch (err) {
        setModalError(
          err instanceof Error
            ? err.message
            : "Không thể nén hoặc tải ảnh sản phẩm (< 200 KB). Vui lòng thử lại."
        );
      } finally {
        setUploadingImage(false);
      }
    },
    [savingProduct, uploadingImage]
  );

  const handleOpenBarcodeScanner = useCallback(async () => {
    setModalError(null);
    barcodeLockRef.current = false;

    if (!cameraPermission?.granted) {
      const perm = await requestCameraPermission();
      if (!perm.granted) {
        Alert.alert("Cần quyền Camera", "Vui lòng cấp quyền camera để quét mã vạch sản phẩm.");
        return;
      }
    }
    setBarcodeScannerOpen(true);
  }, [cameraPermission?.granted, requestCameraPermission]);

  const handleBarcodeScanned = useCallback((result: BarcodeScanningResult) => {
    if (barcodeLockRef.current) return;
    const rawCode = (result.data ?? "").trim();
    if (!rawCode) return;
    barcodeLockRef.current = true;
    setBarcode(rawCode);
    setBarcodeScannerOpen(false);
  }, []);

  const handleSaveProduct = useCallback(async () => {
    if (savingProduct || uploadingImage) return;
    setModalError(null);

    const trimmedName = nameInput.trim();
    const trimmedCategory = categoryInput.trim();
    const priceCents = Number.parseInt(originalPriceInput.replace(/[^\d]/g, ""), 10);
    const stockQty = Number.parseInt(stockInput.replace(/[^\d]/g, ""), 10);
    const hoursRemaining = Number.parseFloat(hoursValidInput.replace(",", "."));

    if (trimmedName.length < 2) {
      setModalError("Vui lòng nhập tên sản phẩm tối thiểu 2 ký tự.");
      return;
    }
    if (trimmedCategory.length < 2) {
      setModalError("Vui lòng nhập hoặc chọn danh mục sản phẩm.");
      return;
    }
    if (!Number.isInteger(priceCents) || priceCents < 1000) {
      setModalError("Vui lòng nhập giá gốc hợp lệ (ví dụ: 40000 cho 40.000đ).");
      return;
    }
    if (!Number.isInteger(stockQty) || stockQty < 0) {
      setModalError("Số lượng tồn kho phải là số nguyên từ 0 trở lên.");
      return;
    }
    if (!Number.isFinite(hoursRemaining) || hoursRemaining <= 0) {
      setModalError("Số giờ còn hạn phải lớn hơn 0 (ví dụ: 4 hoặc 12 giờ).");
      return;
    }

    const expiresAtIso = new Date(Date.now() + hoursRemaining * 3_600_000).toISOString();
    const trimmedBarcode = barcode.trim();
    const metadata: Record<string, unknown> | undefined = trimmedBarcode
      ? { ...(editingProduct?.metadata ?? {}), barcode: trimmedBarcode }
      : editingProduct?.metadata;

    setSavingProduct(true);
    try {
      let saved: ProductItem;
      if (editingProduct) {
        saved = await updatePartnerProduct(editingProduct.id, {
          name: trimmedName,
          category: trimmedCategory,
          food_group: foodGroup,
          original_price_cents: priceCents,
          stock_quantity: stockQty,
          expires_at: expiresAtIso,
          ...(uploadedPublicUrl ? { image_url: uploadedPublicUrl, image_urls: [uploadedPublicUrl] } : {}),
          ...(metadata ? { metadata } : {})
        });
      } else {
        saved = await createPartnerProduct({
          name: trimmedName,
          category: trimmedCategory,
          food_group: foodGroup,
          original_price_cents: priceCents,
          stock_quantity: stockQty,
          expires_at: expiresAtIso,
          ...(uploadedPublicUrl ? { image_url: uploadedPublicUrl, image_urls: [uploadedPublicUrl] } : {}),
          ...(metadata ? { metadata } : {}),
          is_active: true
        });
      }

      if (trimmedBarcode) {
        setBarcodeMemoryMap((prev) => ({ ...prev, [saved.id]: trimmedBarcode }));
      }
      setFoodGroupMemoryMap((prev) => ({ ...prev, [saved.id]: foodGroup }));
      setModalVisible(false);
      await loadProducts();
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : "Không thể lưu thông tin sản phẩm. Vui lòng thử lại."
      );
    } finally {
      setSavingProduct(false);
    }
  }, [
    barcode,
    categoryInput,
    editingProduct,
    foodGroup,
    hoursValidInput,
    loadProducts,
    nameInput,
    originalPriceInput,
    savingProduct,
    stockInput,
    uploadedPublicUrl,
    uploadingImage
  ]);

  return (
    <PartnerRoleGate>
      <SafeAreaView style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadProducts();
              }}
              tintColor={COLORS.brand}
            />
          }
        >
          <View style={styles.topActionCard}>
            <View style={styles.flex}>
              <Text style={styles.topActionTitle}>Quầy đăng món nhanh</Text>
              <Text style={styles.topActionSub}>
                Chụp ảnh nén tự động ≤ 200 KB, quét mã vạch bao bì & tự động tính nhãn Xanh/Vàng/Đỏ
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={openCreateModal}
              style={({ pressed }) => [styles.addProductBtn, pressed && styles.btnPressed]}
            >
              <Text style={styles.addProductBtnText}>＋ Thêm món</Text>
            </Pressable>
          </View>

          {errorText ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}

          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={COLORS.brand} />
              <Text style={styles.mutedText}>Đang tải danh mục món tại cửa hàng...</Text>
            </View>
          ) : products.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Chưa có món nào đang đăng bán</Text>
              <Text style={styles.mutedText}>
                Bấm “＋ Thêm món” để chụp thực phẩm dư trong ngày và mở bán ngay trên MIO.
              </Text>
            </View>
          ) : (
            products.map((item) => {
              const isActive = activeMap[item.id] ?? true;
              const isBusy = busyProductId === item.id;
              const rememberedBarcode =
                (typeof item.metadata?.barcode === "string" && item.metadata.barcode) ||
                barcodeMemoryMap[item.id];

              return (
                <View key={item.id} style={styles.productCard}>
                  <View style={styles.productTopRow}>
                    {item.image_url ? (
                      <Image source={{ uri: item.image_url }} style={styles.productThumb} />
                    ) : (
                      <View style={styles.productThumbPlaceholder}>
                        <Text style={styles.productThumbEmoji}>🍱</Text>
                      </View>
                    )}

                    <View style={styles.productMainInfo}>
                      <View style={styles.badgeLine}>
                        <FreshnessBadge label={item.label} compact />
                        {item.category ? (
                          <Text style={styles.categoryTag}>{item.category}</Text>
                        ) : null}
                      </View>

                      <Text style={styles.productName} numberOfLines={2}>
                        {item.name}
                      </Text>

                      <View style={styles.priceRow}>
                        <Text style={styles.salePrice}>{formatVnd(item.sale_price_cents)}</Text>
                        {item.original_price_cents > item.sale_price_cents ? (
                          <Text style={styles.originalPrice}>
                            {formatVnd(item.original_price_cents)}
                          </Text>
                        ) : null}
                      </View>

                      <Text style={styles.expiryText}>{formatExpiryText(item.expires_at)}</Text>
                      {rememberedBarcode ? (
                        <Text style={styles.barcodeTag}>Mã vạch: {rememberedBarcode}</Text>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.controlsRow}>
                    {/* Điều chỉnh tồn kho +1 / -1 một chạm */}
                    <View style={styles.stockBox}>
                      <Text style={styles.stockLabel}>Tồn kho:</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Giảm 1 tồn kho"
                        disabled={isBusy || item.quantity_available <= 0}
                        onPress={() => void handleQuickAdjustStock(item, -1)}
                        style={[
                          styles.stepperBtn,
                          (isBusy || item.quantity_available <= 0) && styles.btnDisabled
                        ]}
                      >
                        <Text style={styles.stepperBtnText}>−1</Text>
                      </Pressable>
                      <Text style={styles.stockCountText}>{item.quantity_available}</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Tăng 1 tồn kho"
                        disabled={isBusy}
                        onPress={() => void handleQuickAdjustStock(item, 1)}
                        style={[styles.stepperBtn, isBusy && styles.btnDisabled]}
                      >
                        <Text style={styles.stepperBtnText}>+1</Text>
                      </Pressable>
                    </View>

                    {/* Bật/tắt hiển thị + nút Sửa */}
                    <View style={styles.rightControls}>
                      <View style={styles.activeToggleWrap}>
                        <Text style={styles.activeLabel}>{isActive ? "Đang bán" : "Tạm ẩn"}</Text>
                        <Switch
                          value={isActive}
                          disabled={isBusy}
                          onValueChange={(next) => void handleToggleProductActive(item, next)}
                          trackColor={{ false: COLORS.border, true: COLORS.brandLight }}
                          thumbColor={isActive ? COLORS.brand : COLORS.textSubtle}
                        />
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => openEditModal(item)}
                        style={({ pressed }) => [styles.editBtn, pressed && styles.btnPressed]}
                      >
                        <Text style={styles.editBtnText}>Sửa</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>

        {/* Modal Thêm / Sửa sản phẩm */}
        <Modal
          visible={modalVisible}
          animationType="slide"
          onRequestClose={() => {
            if (!savingProduct) setModalVisible(false);
          }}
        >
          <SafeAreaView style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingProduct ? "Sửa sản phẩm tại quầy" : "Thêm sản phẩm mới"}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={savingProduct}
                onPress={() => setModalVisible(false)}
                style={styles.closeModalBtn}
              >
                <Text style={styles.closeModalText}>Đóng</Text>
              </Pressable>
            </View>

            <KeyboardAvoidingView
              style={styles.flex}
              behavior={Platform.OS === "ios" ? "padding" : undefined}
            >
              <ScrollView
                contentContainerStyle={styles.modalScroll}
                keyboardShouldPersistTaps="handled"
              >
                {modalError ? (
                  <View style={styles.errorCard}>
                    <Text style={styles.errorText}>{modalError}</Text>
                  </View>
                ) : null}

                {/* 1. Ảnh sản phẩm nén < 200 KB */}
                <Text style={styles.fieldLabel}>Ảnh thực tế món (tự nén ≤ 200 KB)</Text>
                <View style={styles.imagePickerRow}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={uploadingImage || savingProduct}
                    onPress={() => void handlePickAndUploadImage("camera")}
                    style={({ pressed }) => [styles.outlineBtn, pressed && styles.btnPressed]}
                  >
                    <Text style={styles.outlineBtnText}>📷 Chụp ảnh</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={uploadingImage || savingProduct}
                    onPress={() => void handlePickAndUploadImage("gallery")}
                    style={({ pressed }) => [styles.outlineBtn, pressed && styles.btnPressed]}
                  >
                    <Text style={styles.outlineBtnText}>🖼️ Thư viện</Text>
                  </Pressable>
                </View>

                {uploadingImage ? (
                  <View style={styles.uploadingRow}>
                    <ActivityIndicator size="small" color={COLORS.brand} />
                    <Text style={styles.uploadingText}>
                      Đang nén ảnh dưới 200 KB và tải lên...
                    </Text>
                  </View>
                ) : null}

                {imagePreviewUrl ? (
                  <View style={styles.previewBox}>
                    <Image source={{ uri: imagePreviewUrl }} style={styles.previewImg} />
                    <View style={styles.flex}>
                      <Text style={styles.previewReadyText}>✓ Đã sẵn sàng ảnh hiển thị</Text>
                      {compressedKb !== null ? (
                        <Text style={styles.previewSubText}>
                          Dung lượng sau nén: {compressedKb} KB (chuẩn ≤ 200 KB)
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ) : null}

                {/* 2. Quét mã vạch bao bì */}
                <Text style={styles.fieldLabel}>Mã vạch sản phẩm (EAN / UPC / Code128)</Text>
                <View style={styles.barcodeRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      barcodeScannerOpen
                        ? setBarcodeScannerOpen(false)
                        : void handleOpenBarcodeScanner()
                    }
                    style={({ pressed }) => [styles.barcodeScanBtn, pressed && styles.btnPressed]}
                  >
                    <Text style={styles.barcodeScanBtnText}>
                      {barcodeScannerOpen ? "Đóng quét mã vạch" : "🔍 Quét mã vạch bao bì"}
                    </Text>
                  </Pressable>
                  {barcode ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setBarcode("")}
                      style={styles.clearBarcodeBtn}
                    >
                      <Text style={styles.clearBarcodeText}>Xóa mã</Text>
                    </Pressable>
                  ) : null}
                </View>

                {barcodeScannerOpen ? (
                  <View style={styles.barcodeCameraBox}>
                    <CameraView
                      style={styles.cameraFill}
                      facing="back"
                      barcodeScannerSettings={{
                        barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128"]
                      }}
                      onBarcodeScanned={handleBarcodeScanned}
                    />
                    <View style={styles.barcodeOverlay}>
                      <Text style={styles.barcodeOverlayText}>
                        Đưa mã vạch EAN-13 / EAN-8 / UPC / Code128 vào khung quét
                      </Text>
                    </View>
                  </View>
                ) : null}

                {barcode ? (
                  <View style={styles.scannedBarcodeCard}>
                    <Text style={styles.scannedBarcodeLabel}>Mã vạch đã ghi nhận (metadata.barcode):</Text>
                    <Text selectable style={styles.scannedBarcodeValue}>
                      {barcode}
                    </Text>
                  </View>
                ) : null}

                {/* 3. Tên sản phẩm */}
                <Text style={styles.fieldLabel}>Tên sản phẩm *</Text>
                <TextInput
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder="VD: Combo Bánh Mì Bơ Tỏi Cuối Ngày"
                  placeholderTextColor={COLORS.textSubtle}
                  maxLength={180}
                  style={styles.textInput}
                />

                {/* 4. Danh mục */}
                <Text style={styles.fieldLabel}>Danh mục *</Text>
                <TextInput
                  value={categoryInput}
                  onChangeText={setCategoryInput}
                  placeholder="VD: Bánh ngọt, Cơm hộp..."
                  placeholderTextColor={COLORS.textSubtle}
                  maxLength={80}
                  style={styles.textInput}
                />
                <View style={styles.presetWrap}>
                  {CATEGORY_PRESETS.map((preset) => {
                    const selected = categoryInput.trim() === preset;
                    return (
                      <Pressable
                        key={preset}
                        accessibilityRole="button"
                        onPress={() => setCategoryInput(preset)}
                        style={[styles.presetChip, selected && styles.presetChipActive]}
                      >
                        <Text
                          style={[styles.presetChipText, selected && styles.presetChipTextActive]}
                        >
                          {preset}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* 5. Nhóm thực phẩm */}
                <Text style={styles.fieldLabel}>Nhóm thực phẩm *</Text>
                <View style={styles.foodGroupCol}>
                  {FOOD_GROUP_OPTIONS.map((opt) => {
                    const active = foodGroup === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        onPress={() => setFoodGroup(opt.key)}
                        style={[styles.foodGroupCard, active && styles.foodGroupCardActive]}
                      >
                        <Text style={[styles.foodGroupTitle, active && styles.foodGroupTitleActive]}>
                          {opt.label}
                        </Text>
                        <Text style={styles.foodGroupHint}>{opt.hint}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* 6. Giá gốc, Tồn kho, Số giờ còn hạn */}
                <View style={styles.splitRow}>
                  <View style={styles.flex}>
                    <Text style={styles.fieldLabel}>Giá gốc (VNĐ) *</Text>
                    <TextInput
                      value={originalPriceInput}
                      onChangeText={(v) => setOriginalPriceInput(v.replace(/[^\d]/g, ""))}
                      placeholder="VD: 50000"
                      placeholderTextColor={COLORS.textSubtle}
                      keyboardType="number-pad"
                      style={styles.textInput}
                    />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.fieldLabel}>Tồn kho *</Text>
                    <TextInput
                      value={stockInput}
                      onChangeText={(v) => setStockInput(v.replace(/[^\d]/g, ""))}
                      placeholder="VD: 5"
                      placeholderTextColor={COLORS.textSubtle}
                      keyboardType="number-pad"
                      style={styles.textInput}
                    />
                  </View>
                </View>

                <Text style={styles.fieldLabel}>Số giờ còn hạn sử dụng *</Text>
                <TextInput
                  value={hoursValidInput}
                  onChangeText={setHoursValidInput}
                  placeholder="VD: 4 (tự tính thời điểm hết hạn ISO)"
                  placeholderTextColor={COLORS.textSubtle}
                  keyboardType="decimal-pad"
                  style={styles.textInput}
                />
                <Text style={styles.helperHint}>
                  Hệ thống MIO tự động gắn nhãn Xanh / Vàng / Đỏ và mức giảm giá tối ưu dựa trên nhóm
                  thực phẩm & thời gian còn hạn.
                </Text>

                <Pressable
                  accessibilityRole="button"
                  disabled={savingProduct || uploadingImage}
                  onPress={() => void handleSaveProduct()}
                  style={({ pressed }) => [
                    styles.saveBtn,
                    (savingProduct || uploadingImage) && styles.btnDisabled,
                    pressed && styles.btnPressed
                  ]}
                >
                  {savingProduct ? (
                    <ActivityIndicator size="small" color={COLORS.surface} />
                  ) : (
                    <Text style={styles.saveBtnText}>
                      {editingProduct ? "Lưu cập nhật sản phẩm" : "Đăng bán ngay tại quầy"}
                    </Text>
                  )}
                </Pressable>
              </ScrollView>
            </KeyboardAvoidingView>
          </SafeAreaView>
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
  topActionCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.md
  },
  topActionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text
  },
  topActionSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
    lineHeight: 17
  },
  addProductBtn: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 3
  },
  addProductBtnText: {
    color: COLORS.surface,
    fontSize: 13,
    fontWeight: "800"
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
  productCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.md
  },
  productTopRow: {
    flexDirection: "row",
    gap: SPACING.md
  },
  productThumb: {
    width: 76,
    height: 76,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.bg
  },
  productThumbPlaceholder: {
    width: 76,
    height: 76,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.brandLight,
    alignItems: "center",
    justifyContent: "center"
  },
  productThumbEmoji: {
    fontSize: 28
  },
  productMainInfo: {
    flex: 1,
    gap: 3
  },
  badgeLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6
  },
  categoryTag: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.textMuted,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full
  },
  productName: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: SPACING.sm
  },
  salePrice: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.brandDark
  },
  originalPrice: {
    fontSize: 12,
    color: COLORS.textSubtle,
    textDecorationLine: "line-through"
  },
  expiryText: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  barcodeTag: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    gap: SPACING.sm
  },
  stockBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  stockLabel: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: "600"
  },
  stepperBtn: {
    backgroundColor: COLORS.brandLight,
    borderWidth: 1,
    borderColor: COLORS.brand,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  stepperBtnText: {
    color: COLORS.brandDark,
    fontSize: 12,
    fontWeight: "800"
  },
  stockCountText: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text,
    minWidth: 22,
    textAlign: "center"
  },
  rightControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  activeToggleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  activeLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  editBtn: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.sm + 4,
    paddingVertical: 6
  },
  editBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.text
  },
  modalContainer: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.text
  },
  closeModalBtn: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4
  },
  closeModalText: {
    color: COLORS.brand,
    fontSize: 14,
    fontWeight: "700"
  },
  modalScroll: {
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    paddingBottom: SPACING.xxl
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: 4
  },
  imagePickerRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  outlineBtn: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm + 3,
    alignItems: "center"
  },
  outlineBtnText: {
    color: COLORS.brandDark,
    fontSize: 13,
    fontWeight: "700"
  },
  uploadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  uploadingText: {
    fontSize: 12,
    color: COLORS.brandDark,
    fontWeight: "600"
  },
  previewBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.sm + 2,
    gap: SPACING.md
  },
  previewImg: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.bg
  },
  previewReadyText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.labelGreenText
  },
  previewSubText: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2
  },
  barcodeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  barcodeScanBtn: {
    flex: 1,
    backgroundColor: COLORS.brandLight,
    borderWidth: 1,
    borderColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm + 3,
    alignItems: "center"
  },
  barcodeScanBtnText: {
    color: COLORS.brandDark,
    fontSize: 13,
    fontWeight: "800"
  },
  clearBarcodeBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    backgroundColor: COLORS.dangerLight,
    borderRadius: RADIUS.md
  },
  clearBarcodeText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: "700"
  },
  barcodeCameraBox: {
    height: 210,
    borderRadius: RADIUS.md,
    overflow: "hidden",
    backgroundColor: "#0F172A",
    position: "relative"
  },
  cameraFill: {
    flex: 1
  },
  barcodeOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(15, 23, 42, 0.75)",
    padding: SPACING.sm
  },
  barcodeOverlayText: {
    color: COLORS.surface,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center"
  },
  scannedBarcodeCard: {
    backgroundColor: COLORS.labelGreenBg,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
    gap: 2
  },
  scannedBarcodeLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.labelGreenText
  },
  scannedBarcodeValue: {
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 1.5,
    color: COLORS.text
  },
  textInput: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 3,
    fontSize: 14,
    color: COLORS.text
  },
  presetWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  presetChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5
  },
  presetChipActive: {
    backgroundColor: COLORS.brandLight,
    borderColor: COLORS.brand
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  presetChipTextActive: {
    color: COLORS.brandDark,
    fontWeight: "700"
  },
  foodGroupCol: {
    gap: SPACING.xs + 2
  },
  foodGroupCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.sm + 2
  },
  foodGroupCardActive: {
    backgroundColor: COLORS.brandLight,
    borderColor: COLORS.brand
  },
  foodGroupTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text
  },
  foodGroupTitleActive: {
    color: COLORS.brandDark
  },
  foodGroupHint: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2
  },
  splitRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  helperHint: {
    fontSize: 12,
    color: COLORS.textMuted,
    lineHeight: 17
  },
  saveBtn: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: SPACING.sm
  },
  saveBtnText: {
    color: COLORS.surface,
    fontSize: 15,
    fontWeight: "800"
  },
  btnDisabled: {
    opacity: 0.55
  },
  btnPressed: {
    opacity: 0.82
  }
});
