import type { QueuedProofPhoto, VolunteerStage } from "../types/volunteer";
import { MobileApiError } from "./apiClient";
import { secureStorage } from "./secureStorage";
import {
  requestTaskPhotoUploadUrl,
  submitTaskPhoto,
  type VolunteerPhotoContentType
} from "./volunteerClient";

export const VOLUNTEER_PROOF_QUEUE_STORAGE_KEY = "mio_vol_proof_queue_v1";
export const MAX_QUEUED_PROOF_PHOTOS = 20;

export interface EnqueueProofPhotoInput {
  taskId: string;
  stage: VolunteerStage;
  localUri: string;
  contentType: VolunteerPhotoContentType;
  lat?: number;
  lng?: number;
  blurScore?: number;
  brightness?: number;
  takenAt?: string;
}

export type ProofBinaryUploadFn = (
  signedUrl: string,
  localUri: string,
  contentType: VolunteerPhotoContentType
) => Promise<void>;

export interface FlushProofPhotoQueueResult {
  uploaded: number;
  failed: number;
  remaining: number;
}

const ALLOWED_CONTENT_TYPES = new Set<VolunteerPhotoContentType>([
  "image/jpeg",
  "image/png",
  "image/webp"
]);

function generateQueueItemId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `proof_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

async function readQueue(): Promise<QueuedProofPhoto[]> {
  const raw = await secureStorage.getItem(VOLUNTEER_PROOF_QUEUE_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedProofPhoto =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as QueuedProofPhoto).id === "string" &&
        typeof (item as QueuedProofPhoto).taskId === "string" &&
        typeof (item as QueuedProofPhoto).localUri === "string"
    );
  } catch {
    return [];
  }
}

async function writeQueue(items: QueuedProofPhoto[]): Promise<void> {
  if (items.length === 0) {
    await secureStorage.deleteItem(VOLUNTEER_PROOF_QUEUE_STORAGE_KEY);
    return;
  }
  const capped = items.slice(-MAX_QUEUED_PROOF_PHOTOS);
  await secureStorage.setItem(VOLUNTEER_PROOF_QUEUE_STORAGE_KEY, JSON.stringify(capped));
}

/**
 * Thêm ảnh minh chứng vào hàng đợi ngoại tuyến (tối đa 20 ảnh) kèm thời gian chụp ISO + tọa độ GPS.
 */
export async function enqueueProofPhoto(
  input: EnqueueProofPhotoInput
): Promise<QueuedProofPhoto> {
  const taskId = (input.taskId ?? "").trim();
  const localUri = (input.localUri ?? "").trim();
  if (!taskId) {
    throw new MobileApiError("Thiếu mã nhiệm vụ cho ảnh minh chứng.", 400, "VALIDATION_ERROR");
  }
  if (!localUri) {
    throw new MobileApiError("Thiếu đường dẫn ảnh cục bộ.", 400, "VALIDATION_ERROR");
  }
  if (input.stage !== "pickup" && input.stage !== "distribute") {
    throw new MobileApiError("Giai đoạn ảnh minh chứng không hợp lệ.", 400, "VALIDATION_ERROR");
  }
  if (!ALLOWED_CONTENT_TYPES.has(input.contentType)) {
    throw new MobileApiError("Chỉ hỗ trợ ảnh JPG, PNG hoặc WEBP.", 400, "VALIDATION_ERROR");
  }

  const nowIso = new Date().toISOString();
  const item: QueuedProofPhoto = {
    id: generateQueueItemId(),
    taskId,
    stage: input.stage,
    localUri,
    contentType: input.contentType,
    takenAt: input.takenAt ?? nowIso,
    ...(typeof input.lat === "number" && Number.isFinite(input.lat) ? { lat: input.lat } : {}),
    ...(typeof input.lng === "number" && Number.isFinite(input.lng) ? { lng: input.lng } : {}),
    ...(typeof input.blurScore === "number" && Number.isFinite(input.blurScore)
      ? { blurScore: input.blurScore }
      : {}),
    ...(typeof input.brightness === "number" && Number.isFinite(input.brightness)
      ? { brightness: input.brightness }
      : {}),
    retries: 0,
    lastError: null,
    createdAt: nowIso
  };

  const current = await readQueue();
  current.push(item);
  await writeQueue(current);
  return item;
}

export async function listQueuedProofPhotos(taskId?: string): Promise<QueuedProofPhoto[]> {
  const items = await readQueue();
  const filterId = taskId?.trim();
  if (!filterId) return items;
  return items.filter((item) => item.taskId === filterId);
}

export async function removeQueuedProofPhoto(id: string): Promise<boolean> {
  const cleanId = (id ?? "").trim();
  if (!cleanId) return false;
  const current = await readQueue();
  const next = current.filter((item) => item.id !== cleanId);
  if (next.length === current.length) return false;
  await writeQueue(next);
  return true;
}

export async function clearProofPhotoQueue(): Promise<void> {
  await secureStorage.deleteItem(VOLUNTEER_PROOF_QUEUE_STORAGE_KEY);
}

let flushInFlight: Promise<FlushProofPhotoQueueResult> | null = null;

/**
 * Đồng bộ lần lượt (FIFO) toàn bộ ảnh minh chứng đang chờ tải lên (tuần tự hóa chống bấm trùng):
 * 1) POST /volunteer/tasks/:id/photos/upload-url
 * 2) Tải nhị phân lên signed_url qua uploadBinaryFn
 * 3) POST /volunteer/tasks/:id/photos kèm taken_at, lat, lng, blur_score, brightness
 * Thành công -> xóa khỏi hàng đợi; lỗi mạng/5xx -> tăng retries, lưu lastError và giữ lại để thử lần sau.
 */
export async function flushProofPhotoQueue(
  uploadBinaryFn: ProofBinaryUploadFn
): Promise<FlushProofPhotoQueueResult> {
  if (flushInFlight) {
    return flushInFlight;
  }

  flushInFlight = (async () => {
    const snapshot = await readQueue();
    let uploaded = 0;
    let failed = 0;

    for (const item of snapshot) {
      try {
        const uploadTarget = await requestTaskPhotoUploadUrl(
          item.taskId,
          item.stage,
          item.contentType
        );
        await uploadBinaryFn(uploadTarget.signed_url, item.localUri, item.contentType);
        await submitTaskPhoto(item.taskId, {
          stage: item.stage,
          photo_url: uploadTarget.public_url,
          taken_at: item.takenAt,
          lat: item.lat,
          lng: item.lng,
          blur_score: item.blurScore,
          brightness: item.brightness
        });

        const latest = await readQueue();
        await writeQueue(latest.filter((entry) => entry.id !== item.id));
        uploaded += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const latest = await readQueue();
        const updated = latest.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                retries: entry.retries + 1,
                lastError: message
              }
            : entry
        );
        await writeQueue(updated);
        failed += 1;
      }
    }

    const remaining = (await readQueue()).length;
    return { uploaded, failed, remaining };
  })();

  try {
    return await flushInFlight;
  } finally {
    flushInFlight = null;
  }
}
