import type { ComplaintReasonCode, ComplaintRecord } from "../types/api";
import { apiRequest, generateIdempotencyKey, MobileApiError } from "./apiClient";

/**
 * Giới hạn cứng 200 KB cho mỗi ảnh minh chứng khiếu nại (theo kế hoạch §1 & M-1).
 */
export const MAX_COMPLAINT_IMAGE_BYTES = 200 * 1024;
export const MAX_COMPLAINT_IMAGE_COUNT = 8;
export const MIN_COMPLAINT_ISSUE_LENGTH = 10;

export const COMPLAINT_IMAGE_WIDTH_STEPS = [1200, 960, 720] as const;
export const COMPLAINT_IMAGE_QUALITY_STEPS = [0.78, 0.62, 0.48, 0.35] as const;

export type ComplaintImageMimeType = "image/jpeg" | "image/png" | "image/webp";

export interface CompressImageInput {
  uri: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
  mimeType?: ComplaintImageMimeType;
}

export interface CompressAttemptOptions {
  uri: string;
  maxWidth: number;
  quality: number;
  format: "jpeg" | "webp";
}

export interface CompressAttemptOutput {
  uri: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  contentType?: ComplaintImageMimeType;
}

export type ImageCompressorFn = (options: CompressAttemptOptions) => Promise<CompressAttemptOutput>;

export interface CompressedImageResult {
  uri: string;
  width: number;
  height?: number;
  sizeBytes: number;
  quality: number;
  contentType: ComplaintImageMimeType;
  attempts: number;
}

export interface ComplaintUploadUrlData {
  path: string;
  token: string;
  signed_url: string;
  public_url: string;
}

export interface CreateComplaintInput {
  order_id: string;
  reason_code: ComplaintReasonCode;
  issue: string;
  image_urls: string[];
  product_names?: string[];
}

export const COMPLAINT_REASON_LABELS: Record<ComplaintReasonCode, { label: string; description: string }> = {
  spoiled_expired: {
    label: "Hư hỏng / hết hạn",
    description: "Thực phẩm có dấu hiệu ôi thiu, mốc, hư hỏng hoặc quá hạn sử dụng"
  },
  wrong_item: {
    label: "Giao sai sản phẩm",
    description: "Sản phẩm nhận được không đúng loại, hương vị hoặc mô tả đã đặt"
  },
  missing_items: {
    label: "Thiếu sản phẩm",
    description: "Số lượng thực nhận ít hơn số lượng ghi trên đơn hàng"
  },
  other: {
    label: "Lý do khác",
    description: "Các vấn đề khác liên quan đến chất lượng hoặc đóng gói đơn hàng"
  }
};

const VALID_REASONS = new Set<ComplaintReasonCode>([
  "wrong_item",
  "spoiled_expired",
  "missing_items",
  "other"
]);

/**
 * Nén ảnh lặp theo bậc chất lượng & kích thước để đảm bảo đầu ra <= 200 KB:
 * - Bậc 1 (rộng tối đa 1200px): quality 0.78 -> 0.62 -> 0.48 -> 0.35
 * - Bậc 2 (nếu vẫn > 200 KB): hạ chiều rộng 960px -> 720px với quality 0.62 -> 0.48 -> 0.35
 * Nếu vẫn vượt ngân sách sẽ báo lỗi tiếng Việt rõ ràng.
 */
export async function compressImageToBudget(
  input: CompressImageInput,
  compressorFn: ImageCompressorFn,
  maxBytes: number = MAX_COMPLAINT_IMAGE_BYTES
): Promise<CompressedImageResult> {
  if (!input?.uri || !input.uri.trim()) {
    throw new MobileApiError("Đường dẫn ảnh không hợp lệ.", 400, "INVALID_IMAGE_URI");
  }
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new MobileApiError("Ngân sách dung lượng ảnh không hợp lệ.", 400, "INVALID_MAX_BYTES");
  }

  // Nếu ảnh gốc đã nhỏ hơn hoặc bằng 200 KB và chiều rộng <= 1200px thì giữ nguyên
  if (
    typeof input.sizeBytes === "number" &&
    input.sizeBytes > 0 &&
    input.sizeBytes <= maxBytes &&
    (input.width === undefined || input.width <= COMPLAINT_IMAGE_WIDTH_STEPS[0])
  ) {
    return {
      uri: input.uri,
      width: input.width ?? COMPLAINT_IMAGE_WIDTH_STEPS[0],
      height: input.height,
      sizeBytes: input.sizeBytes,
      quality: 1,
      contentType: input.mimeType ?? "image/jpeg",
      attempts: 0
    };
  }

  const plan: Array<{ maxWidth: number; quality: number }> = [];
  const seen = new Set<string>();

  for (let wIdx = 0; wIdx < COMPLAINT_IMAGE_WIDTH_STEPS.length; wIdx += 1) {
    const stepWidth = COMPLAINT_IMAGE_WIDTH_STEPS[wIdx];
    if (stepWidth === undefined) continue;
    const effectiveWidth =
      typeof input.width === "number" && input.width > 0
        ? Math.min(Math.round(input.width), stepWidth)
        : stepWidth;

    const qualities: readonly number[] =
      wIdx === 0 ? COMPLAINT_IMAGE_QUALITY_STEPS : [0.62, 0.48, 0.35];

    for (const quality of qualities) {
      const key = `${effectiveWidth}:${quality}`;
      if (seen.has(key)) continue;
      seen.add(key);
      plan.push({ maxWidth: effectiveWidth, quality });
    }
  }

  let attempts = 0;
  let lastSizeBytes = input.sizeBytes ?? 0;

  for (const step of plan) {
    attempts += 1;
    const output = await compressorFn({
      uri: input.uri,
      maxWidth: step.maxWidth,
      quality: step.quality,
      format: "jpeg"
    });

    if (!Number.isFinite(output.sizeBytes) || output.sizeBytes <= 0) {
      continue;
    }

    lastSizeBytes = output.sizeBytes;
    if (output.sizeBytes <= maxBytes) {
      return {
        uri: output.uri,
        width: output.width ?? step.maxWidth,
        height: output.height,
        sizeBytes: output.sizeBytes,
        quality: step.quality,
        contentType: output.contentType ?? "image/jpeg",
        attempts
      };
    }
  }

  const limitKb = Math.round(maxBytes / 1024);
  const actualKb = lastSizeBytes > 0 ? Math.ceil(lastSizeBytes / 1024) : 0;
  const sizeDetail = actualKb > 0 ? ` (sau khi nén vẫn còn ${actualKb} KB)` : "";
  throw new MobileApiError(
    `Ảnh minh chứng vượt quá giới hạn ${limitKb} KB${sizeDetail}. Vui lòng chọn ảnh nhẹ hơn hoặc chụp lại ở khoảng cách gần hơn.`,
    413,
    "IMAGE_TOO_LARGE",
    { max_bytes: maxBytes, last_size_bytes: lastSizeBytes, attempts }
  );
}

/**
 * Xin link ký tạm tải ảnh minh chứng khiếu nại (POST /orders/complaints/upload-url).
 */
export async function requestComplaintUploadUrl(
  orderId: string,
  contentType: ComplaintImageMimeType = "image/jpeg"
): Promise<ComplaintUploadUrlData> {
  const trimmedOrderId = (orderId ?? "").trim();
  if (!trimmedOrderId) {
    throw new MobileApiError("Thiếu mã đơn hàng để tải ảnh minh chứng.", 400, "INVALID_ORDER_ID");
  }

  return apiRequest<ComplaintUploadUrlData>("/orders/complaints/upload-url", {
    method: "POST",
    auth: true,
    body: {
      order_id: trimmedOrderId,
      content_type: contentType
    }
  });
}

/**
 * Gửi khiếu nại đơn hàng (POST /orders/complaints) kèm header Idempotency-Key chống gửi trùng.
 */
export async function createComplaint(
  input: CreateComplaintInput,
  idempotencyKey?: string
): Promise<ComplaintRecord> {
  const orderId = (input.order_id ?? "").trim();
  if (!orderId) {
    throw new MobileApiError("Mã đơn hàng không hợp lệ.", 400, "INVALID_ORDER_ID");
  }

  if (!VALID_REASONS.has(input.reason_code)) {
    throw new MobileApiError("Lý do khiếu nại không hợp lệ.", 400, "INVALID_REASON_CODE");
  }

  const issue = (input.issue ?? "").trim();
  if (issue.length < MIN_COMPLAINT_ISSUE_LENGTH) {
    throw new MobileApiError(
      `Vui lòng mô tả vấn đề tối thiểu ${MIN_COMPLAINT_ISSUE_LENGTH} ký tự.`,
      400,
      "ISSUE_TOO_SHORT"
    );
  }
  if (issue.length > 5000) {
    throw new MobileApiError("Mô tả vấn đề tối đa 5000 ký tự.", 400, "ISSUE_TOO_LONG");
  }

  const imageUrls = (input.image_urls ?? []).map((u) => u.trim()).filter(Boolean);
  if (imageUrls.length < 1) {
    throw new MobileApiError("Cần ít nhất 1 ảnh minh chứng để gửi khiếu nại.", 400, "IMAGE_REQUIRED");
  }
  if (imageUrls.length > MAX_COMPLAINT_IMAGE_COUNT) {
    throw new MobileApiError(
      `Chỉ được đính kèm tối đa ${MAX_COMPLAINT_IMAGE_COUNT} ảnh minh chứng.`,
      400,
      "TOO_MANY_IMAGES"
    );
  }

  const body: {
    order_id: string;
    reason_code: ComplaintReasonCode;
    issue: string;
    image_urls: string[];
    product_names?: string[];
  } = {
    order_id: orderId,
    reason_code: input.reason_code,
    issue,
    image_urls: imageUrls
  };

  const cleanNames = (input.product_names ?? []).map((n) => n.trim()).filter(Boolean);
  if (cleanNames.length > 0) {
    body.product_names = cleanNames.slice(0, 50);
  }

  const resolvedIdempotencyKey =
    idempotencyKey && idempotencyKey.trim().length >= 8
      ? idempotencyKey.trim()
      : generateIdempotencyKey("complaint");

  return apiRequest<ComplaintRecord>("/orders/complaints", {
    method: "POST",
    auth: true,
    idempotencyKey: resolvedIdempotencyKey,
    body
  });
}

/**
 * Danh sách khiếu nại của người mua hiện tại (GET /orders/complaints/list).
 */
export async function listComplaints(
  status?: ComplaintRecord["status"]
): Promise<ComplaintRecord[]> {
  const data = await apiRequest<ComplaintRecord[] | { items: ComplaintRecord[] }>(
    "/orders/complaints/list",
    {
      method: "GET",
      auth: true,
      query: status ? { status } : undefined
    }
  );

  if (Array.isArray(data)) return data;
  return Array.isArray(data?.items) ? data.items : [];
}
