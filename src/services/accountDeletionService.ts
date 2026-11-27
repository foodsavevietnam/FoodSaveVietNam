/**
 * Dịch vụ tự xóa tài khoản người dùng (Wave 8B — APP-2b: Apple 5.1.1(v) & Google Play Data Safety).
 *
 * Nguyên tắc bất biến:
 * - TUYỆT ĐỐI KHÔNG xóa `orders`, `order_items`, `wallets`, `ledger_entries`, hoặc `withdrawals`
 *   để `fs_ledger_check()` luôn cân bằng 100% và giữ chứng từ kế toán ẩn danh theo luật định.
 * - Chặn xóa (409) nếu còn đơn hàng đang mở, khiếu nại đang xử lý, ví cửa hàng > 0, lệnh rút đang chờ,
 *   hoặc là quản trị viên hoạt động cuối cùng.
 * - Khi đủ điều kiện: ẩn danh hóa PII trên `profiles`, đóng/tạm ngưng cửa hàng sở hữu, xóa dữ liệu
 *   phiên đẩy / vị trí / giỏ hàng / yêu thích / lịch sử xem, và xóa danh tính `auth.users`.
 */
import type { PostgrestError } from "@supabase/supabase-js";
import { z } from "zod";
import { ERROR_CODES } from "../constants/errors";
import { HTTP_STATUS } from "../constants/http";
import type { UserRole } from "../types/domain";
import { AppError } from "../utils/appError";
import { logger } from "../utils/logger";
import { handleSupabaseError, supabaseAdmin } from "./supabaseService";

export const deleteAccountBodySchema = z
  .object({
    confirmation: z.literal("DELETE"),
    reason: z.string().trim().max(500).optional()
  })
  .strict();

export type DeleteAccountBody = z.infer<typeof deleteAccountBodySchema>;

export type DeletionBlocker =
  | { code: "OPEN_CUSTOMER_ORDERS"; message: string; count: number }
  | { code: "OPEN_STORE_ORDERS"; message: string; count: number }
  | { code: "STORE_WALLET_NON_ZERO"; message: string; balance_cents: number }
  | { code: "OPEN_WITHDRAWALS"; message: string; count: number }
  | { code: "OPEN_COMPLAINTS"; message: string; count: number }
  | { code: "OPEN_STORE_COMPLAINTS"; message: string; count: number }
  | { code: "ADMIN_SELF_DELETE_FORBIDDEN"; message: string };

export interface DeletionEligibilityResult {
  eligible: boolean;
  blockers: DeletionBlocker[];
}

export interface DeleteAccountResult {
  deleted: true;
  deleted_at: string;
  retained_accounting_records: true;
}

interface DbErrorLike {
  code?: string | undefined;
  message?: string | undefined;
  details?: string | undefined;
  hint?: string | undefined;
}

const OPEN_ORDER_STATUSES = ["awaiting_payment", "pending", "confirmed", "ready"] as const;
const OPEN_WITHDRAWAL_STATUSES = ["requested", "approved", "processing"] as const;
const OPEN_COMPLAINT_STATUSES = ["open", "in_review"] as const;

/** 42P01: Postgres thiếu bảng; PGRST205: PostgREST chưa thấy bảng trong schema cache */
const isMissingTableError = (error: DbErrorLike | null | undefined): boolean =>
  Boolean(error && (error.code === "42P01" || error.code === "PGRST205"));

/** 42703: Postgres thiếu cột; PGRST204: PostgREST chưa thấy cột trong schema cache */
const isMissingColumnError = (error: DbErrorLike | null | undefined): boolean =>
  Boolean(error && (error.code === "42703" || error.code === "PGRST204"));

const purgeEphemeralTable = async (
  table: string,
  runDelete: () => PromiseLike<{ error: DbErrorLike | null }>
): Promise<void> => {
  const { error } = await runDelete();
  if (!error) return;
  if (isMissingTableError(error) || isMissingColumnError(error)) {
    logger.warn(`Bỏ qua dọn bảng phụ ${table} khi xóa tài khoản (bảng/cột chưa tồn tại)`, {
      table,
      code: error.code
    });
    return;
  }
  handleSupabaseError(error as PostgrestError, `Failed to purge ${table} during account deletion`);
};

const loadOwnedStoreIds = async (userId: string): Promise<string[]> => {
  const { data, error } = await supabaseAdmin
    .from("stores")
    .select("id")
    .eq("owner_id", userId);

  if (error) {
    if (isMissingTableError(error)) return [];
    handleSupabaseError(error, "Failed to load owned stores");
  }

  return (data ?? [])
    .map((row) => String((row as { id?: unknown }).id ?? ""))
    .filter((id) => id.length > 0);
};

export const accountDeletionService = {
  async getDeletionEligibility(userId: string, role: UserRole): Promise<DeletionEligibilityResult> {
    const blockers: DeletionBlocker[] = [];

    // 1. Đơn mua hàng đang mở của chính người dùng
    const { count: openCustomerOrders, error: customerOrderError } = await supabaseAdmin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("customer_id", userId)
      .in("status", [...OPEN_ORDER_STATUSES]);

    if (customerOrderError && !isMissingTableError(customerOrderError)) {
      handleSupabaseError(customerOrderError, "Failed to check open customer orders");
    }
    if ((openCustomerOrders ?? 0) > 0) {
      const count = openCustomerOrders ?? 0;
      blockers.push({
        code: "OPEN_CUSTOMER_ORDERS",
        message: `Bạn còn ${count} đơn mua hàng đang mở. Vui lòng hoàn tất hoặc hủy đơn trước khi xóa tài khoản.`,
        count
      });
    }

    // 2. Nếu là đối tác hoặc sở hữu cửa hàng: kiểm tra đơn cửa hàng, số dư ví > 0 và lệnh rút đang chờ
    const storeIds = await loadOwnedStoreIds(userId);
    if (storeIds.length > 0) {
      const { count: openStoreOrders, error: storeOrderError } = await supabaseAdmin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .in("store_id", storeIds)
        .in("status", [...OPEN_ORDER_STATUSES]);

      if (storeOrderError && !isMissingTableError(storeOrderError)) {
        handleSupabaseError(storeOrderError, "Failed to check open store orders");
      }
      if ((openStoreOrders ?? 0) > 0) {
        const count = openStoreOrders ?? 0;
        blockers.push({
          code: "OPEN_STORE_ORDERS",
          message: `Cửa hàng của bạn còn ${count} đơn hàng đang xử lý. Vui lòng hoàn tất hoặc hủy đơn trước khi xóa tài khoản.`,
          count
        });
      }

      const { data: storeWallets, error: walletError } = await supabaseAdmin
        .from("wallets")
        .select("balance_cents")
        .in("store_id", storeIds);

      if (walletError && !isMissingTableError(walletError)) {
        handleSupabaseError(walletError, "Failed to check store wallet balance");
      }
      const nonZeroBalances = (storeWallets ?? [])
        .map((row) => Number((row as { balance_cents?: unknown }).balance_cents) || 0)
        .filter((balance) => balance !== 0);
      if (nonZeroBalances.length > 0) {
        const netBalanceCents = nonZeroBalances.reduce((sum, balance) => sum + balance, 0);
        const reportedBalance = netBalanceCents !== 0 ? netBalanceCents : nonZeroBalances[0]!;
        const hasNegative = nonZeroBalances.some((balance) => balance < 0);
        blockers.push({
          code: "STORE_WALLET_NON_ZERO",
          message: hasNegative
            ? `Ví cửa hàng đang có số dư âm (${reportedBalance.toLocaleString("vi-VN")}đ). Vui lòng tất toán công nợ với MIO trước khi xóa tài khoản.`
            : `Ví cửa hàng còn số dư ${reportedBalance.toLocaleString("vi-VN")}đ. Vui lòng rút hết số dư trước khi xóa tài khoản.`,
          balance_cents: reportedBalance
        });
      }

      const { count: openWithdrawals, error: withdrawalError } = await supabaseAdmin
        .from("withdrawals")
        .select("id", { count: "exact", head: true })
        .in("store_id", storeIds)
        .in("status", [...OPEN_WITHDRAWAL_STATUSES]);

      if (withdrawalError && !isMissingTableError(withdrawalError)) {
        handleSupabaseError(withdrawalError, "Failed to check pending withdrawals");
      }
      if ((openWithdrawals ?? 0) > 0) {
        const count = openWithdrawals ?? 0;
        blockers.push({
          code: "OPEN_WITHDRAWALS",
          message: `Cửa hàng còn ${count} lệnh rút tiền đang chờ xử lý. Vui lòng đợi đối soát hoàn tất trước khi xóa tài khoản.`,
          count
        });
      }

      const { count: openStoreComplaints, error: storeComplaintError } = await supabaseAdmin
        .from("complaints")
        .select("id", { count: "exact", head: true })
        .in("store_id", storeIds)
        .in("status", [...OPEN_COMPLAINT_STATUSES]);

      if (storeComplaintError && !isMissingTableError(storeComplaintError)) {
        handleSupabaseError(storeComplaintError, "Failed to check open store complaints");
      }
      if ((openStoreComplaints ?? 0) > 0) {
        const count = openStoreComplaints ?? 0;
        blockers.push({
          code: "OPEN_STORE_COMPLAINTS",
          message: `Cửa hàng còn ${count} khiếu nại đang xử lý. Vui lòng đợi giải quyết xong trước khi xóa tài khoản.`,
          count
        });
      }
    }

    // 3. Khiếu nại đang mở do người dùng gửi
    const { count: openComplaints, error: complaintError } = await supabaseAdmin
      .from("complaints")
      .select("id", { count: "exact", head: true })
      .eq("customer_id", userId)
      .in("status", [...OPEN_COMPLAINT_STATUSES]);

    if (complaintError && !isMissingTableError(complaintError)) {
      handleSupabaseError(complaintError, "Failed to check open complaints");
    }
    if ((openComplaints ?? 0) > 0) {
      const count = openComplaints ?? 0;
      blockers.push({
        code: "OPEN_COMPLAINTS",
        message: `Bạn còn ${count} khiếu nại đang chờ giải quyết. Vui lòng đợi khiếu nại hoàn tất trước khi xóa tài khoản.`,
        count
      });
    }

    // 4. Tuyệt đối không cho tài khoản quản trị viên tự xóa qua cổng người dùng (tránh race condition & mất quyền kiểm soát)
    if (role === "admin") {
      blockers.push({
        code: "ADMIN_SELF_DELETE_FORBIDDEN",
        message: "Tài khoản quản trị viên không được tự xóa qua tính năng tự phục vụ. Vui lòng thu hồi quyền quản trị trước."
      });
    }

    return {
      eligible: blockers.length === 0,
      blockers
    };
  },

  async deleteMyAccount(
    userId: string,
    role: UserRole,
    input: { confirmation: "DELETE"; reason?: string | undefined }
  ): Promise<DeleteAccountResult> {
    if (!input || input.confirmation !== "DELETE") {
      throw new AppError(
        "Vui lòng nhập chính xác DELETE để xác nhận xóa tài khoản.",
        HTTP_STATUS.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR
      );
    }

    if (role === "admin") {
      throw new AppError(
        "Tài khoản quản trị viên không được tự xóa qua tính năng tự phục vụ.",
        HTTP_STATUS.FORBIDDEN,
        ERROR_CODES.AUTH_FORBIDDEN,
        {
          blockers: [
            {
              code: "ADMIN_SELF_DELETE_FORBIDDEN",
              message: "Tài khoản quản trị viên không được tự xóa qua tính năng tự phục vụ. Vui lòng thu hồi quyền quản trị trước."
            }
          ]
        }
      );
    }

    const trimmedReason = input.reason?.trim() ? input.reason.trim() : null;
    const { eligible, blockers } = await this.getDeletionEligibility(userId, role);
    if (!eligible) {
      throw new AppError(
        "Tài khoản chưa đủ điều kiện xóa do còn giao dịch hoặc số dư đang mở.",
        HTTP_STATUS.CONFLICT,
        ERROR_CODES.RESOURCE_CONFLICT,
        { blockers }
      );
    }

    const nowIso = new Date().toISOString();
    const fullProfilePatch = {
      full_name: "Người dùng đã xóa",
      email: `deleted-${userId.slice(0, 8)}@deleted.mio.local`,
      phone: null,
      avatar_url: null,
      status: "suspended" as const,
      metadata: { deleted: true },
      deleted_at: nowIso,
      deletion_reason: trimmedReason,
      updated_at: nowIso
    };

    const { error: profileUpdateError } = await supabaseAdmin
      .from("profiles")
      .update(fullProfilePatch)
      .eq("id", userId);

    // Fail-closed khi chưa áp dụng SQL 046: KHÔNG fallback và KHÔNG gọi auth.admin.deleteUser()
    // vì khóa ngoại ON DELETE CASCADE tới auth.users vẫn còn hiệu lực và sẽ kéo xóa hồ sơ/chứng từ.
    if (profileUpdateError && isMissingColumnError(profileUpdateError)) {
      logger.error("Từ chối xóa tài khoản vì chưa áp dụng SQL 046 (thiếu cột deleted_at/deletion_reason)", {
        code: profileUpdateError.code,
        userId
      });
      throw new AppError(
        "Tính năng xóa tài khoản đang chờ cập nhật cơ sở dữ liệu (SQL 046). Vui lòng thử lại sau.",
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        ERROR_CODES.SUPABASE_ERROR
      );
    }

    if (profileUpdateError) {
      handleSupabaseError(profileUpdateError, "Failed to anonymize profile during account deletion");
    }

    // Nếu sở hữu cửa hàng: tạm ngưng, đóng cửa hàng và xóa PII liên hệ/pháp lý nhưng giữ nguyên store/wallet/ledger
    const ownedStoreIds = await loadOwnedStoreIds(userId);
    if (ownedStoreIds.length > 0) {
      const storeCorePatch = {
        status: "suspended" as const,
        is_open: false,
        updated_at: nowIso
      };
      const storeFullPiiPatch = {
        ...storeCorePatch,
        public_hotline: null,
        legal_name: null,
        tax_code: null,
        facebook_page_id: null,
        facebook_page_name: null,
        marketing_channels: {}
      };
      let { error: storeUpdateError } = await supabaseAdmin
        .from("stores")
        .update(storeFullPiiPatch)
        .eq("owner_id", userId);

      if (storeUpdateError && isMissingColumnError(storeUpdateError)) {
        ({ error: storeUpdateError } = await supabaseAdmin
          .from("stores")
          .update(storeCorePatch)
          .eq("owner_id", userId));
      }

      if (storeUpdateError) {
        handleSupabaseError(storeUpdateError, "Failed to suspend owned stores during account deletion");
      }
    }

    // Ẩn danh hóa hồ sơ tổ chức từ thiện nếu có (giữ nguyên dòng để không gãy donations / impact_reports)
    const charityFullPatch = {
      status: "suspended" as const,
      is_open: false,
      phone: "deleted",
      email: `deleted-charity-${userId.slice(0, 8)}@deleted.mio.local`,
      address: "Đã xóa",
      avatar_url: null,
      metadata: { deleted: true },
      updated_at: nowIso
    };
    const charityCorePatch = {
      status: "suspended" as const,
      is_open: false,
      phone: "deleted",
      email: `deleted-charity-${userId.slice(0, 8)}@deleted.mio.local`,
      address: "Đã xóa",
      updated_at: nowIso
    };
    let { error: charityError } = await supabaseAdmin
      .from("charity_profiles")
      .update(charityFullPatch)
      .eq("owner_id", userId);
    if (charityError && isMissingColumnError(charityError)) {
      ({ error: charityError } = await supabaseAdmin
        .from("charity_profiles")
        .update(charityCorePatch)
        .eq("owner_id", userId));
    }
    if (charityError && !isMissingTableError(charityError)) {
      handleSupabaseError(charityError, "Failed to anonymize charity profile during account deletion");
    }

    // Xóa hồ sơ PII mở rộng của đối tác / khách hàng và dữ liệu phiên đẩy / vị trí / giỏ hàng / yêu thích
    await purgeEphemeralTable("partner_profiles", () =>
      supabaseAdmin.from("partner_profiles").delete().eq("profile_id", userId)
    );
    await purgeEphemeralTable("push_subscriptions", () =>
      supabaseAdmin.from("push_subscriptions").delete().eq("user_id", userId)
    );
    await purgeEphemeralTable("mobile_push_tokens", () =>
      supabaseAdmin.from("mobile_push_tokens").delete().eq("user_id", userId)
    );
    await purgeEphemeralTable("live_locations", () =>
      supabaseAdmin.from("live_locations").delete().eq("actor_kind", "customer").eq("actor_id", userId)
    );
    await purgeEphemeralTable("location_consents", () =>
      supabaseAdmin.from("location_consents").delete().eq("actor_kind", "customer").eq("actor_id", userId)
    );
    await purgeEphemeralTable("cart_items", () =>
      supabaseAdmin.from("cart_items").delete().eq("customer_id", userId)
    );
    await purgeEphemeralTable("cart_items", () =>
      supabaseAdmin.from("cart_items").delete().eq("user_id", userId)
    );
    await purgeEphemeralTable("customer_favorites", () =>
      supabaseAdmin.from("customer_favorites").delete().eq("customer_id", userId)
    );
    await purgeEphemeralTable("customer_recent_views", () =>
      supabaseAdmin.from("customer_recent_views").delete().eq("customer_id", userId)
    );
    await purgeEphemeralTable("favorite_products", () =>
      supabaseAdmin.from("favorite_products").delete().eq("user_id", userId)
    );
    await purgeEphemeralTable("favorite_stores", () =>
      supabaseAdmin.from("favorite_stores").delete().eq("user_id", userId)
    );
    await purgeEphemeralTable("recent_product_views", () =>
      supabaseAdmin.from("recent_product_views").delete().eq("user_id", userId)
    );
    await purgeEphemeralTable("customer_profiles", () =>
      supabaseAdmin.from("customer_profiles").delete().eq("profile_id", userId)
    );

    // Xóa danh tính đăng nhập Supabase Auth (chỉ cảnh báo không chặn nếu auth user đã vắng mặt)
    if (supabaseAdmin.auth?.admin && typeof supabaseAdmin.auth.admin.deleteUser === "function") {
      const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(userId);
      if (authError) {
        const meta = authError as { status?: number; code?: string; message?: string };
        const alreadyAbsent =
          meta.status === 404 ||
          meta.code === "user_not_found" ||
          /not\s*found/i.test(meta.message ?? "");
        if (alreadyAbsent) {
          logger.warn("Danh tính auth.users đã không tồn tại khi xóa tài khoản", { userId });
        } else {
          logger.error("Không thể xóa danh tính auth.users khi xóa tài khoản", {
            userId,
            code: meta.code,
            status: meta.status
          });
          throw new AppError(
            "Không thể xóa thông tin xác thực tài khoản.",
            HTTP_STATUS.INTERNAL_SERVER_ERROR,
            ERROR_CODES.SUPABASE_ERROR
          );
        }
      }
    } else {
      logger.warn("supabaseAdmin.auth.admin.deleteUser không khả dụng trong cấu hình hiện tại", { userId });
    }

    return {
      deleted: true,
      deleted_at: nowIso,
      retained_accounting_records: true
    };
  }
};
