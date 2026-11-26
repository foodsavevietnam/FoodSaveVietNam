import { labelAutomationService } from "../../src/services/labelAutomationService";
import { orderAutomationService } from "../../src/services/orderAutomationService";
import { automationRunService } from "../../src/services/automationRunService";
import { idempotencyService } from "../../src/services/idempotencyService";
import { logger } from "../../src/utils/logger";
import { env } from "../../src/config/env";

// Netlify Scheduled Function hợp nhất (lịch khai báo trong netlify.toml, chạy mỗi 15 phút):
// chạy tuần tự label-automation rồi order-automation với try/catch độc lập để lỗi một tác vụ không chặn tác vụ còn lại.
export const handler = async (): Promise<{ statusCode: number; body: string }> => {
  if (!env.AUTOMATION_ENABLED) {
    return {
      statusCode: 200,
      body: JSON.stringify({
        skipped: true,
        reason: "Automation is disabled until database readiness is verified."
      })
    };
  }

  let label: unknown = null;
  let order: unknown = null;
  const errors: Record<string, string> = {};

  try {
    label = await automationRunService.track("label-automation", "schedule", () =>
      labelAutomationService.run()
    );
    logger.info("Label automation finished", label);
  } catch (error) {
    logger.error("Label automation failed", error);
    errors.label = error instanceof Error ? error.message : String(error);
  }

  try {
    order = await automationRunService.track("order-automation", "schedule", () =>
      orderAutomationService.run()
    );
    logger.info("Order automation finished", order);
  } catch (error) {
    logger.error("Order automation failed", error);
    errors.order = error instanceof Error ? error.message : String(error);
  }

  // Dọn Idempotency-Key hết hạn (fail-safe: không bao giờ ném lỗi, không ảnh hưởng kết quả cron)
  await idempotencyService.purgeExpired();

  const ok = Object.keys(errors).length === 0;
  return {
    statusCode: ok ? 200 : 500,
    body: JSON.stringify({ ok, label, order, errors })
  };
};
