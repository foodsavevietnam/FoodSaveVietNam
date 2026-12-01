import { Router } from "express";
import { orderController } from "../controllers/orderController";
import { requireRoles } from "../middlewares/authMiddleware";
import { idempotency } from "../middlewares/idempotency";
import { validateRequest } from "../middlewares/validateRequest";
import { uuidParamSchema } from "../schemas/commonSchemas";
import {
  cancelOrderBodySchema,
  chatMessageBodySchema,
  confirmPaymentBodySchema,
  createComplaintBodySchema,
  createMomoPaymentBodySchema,
  createOrderBodySchema,
  complaintListQuerySchema,
  complaintUploadBodySchema,
  createReviewBodySchema,
  respondComplaintBodySchema,
  momoWebhookMockBodySchema,
  orderListQuerySchema,
  updateComplaintBodySchema,
  updateOrderStatusBodySchema
} from "../schemas/orderSchemas";
import { asyncHandler } from "../utils/asyncHandler";

export const orderRoutes = Router();

orderRoutes.get("/", requireRoles("customer", "partner", "admin"), validateRequest({ query: orderListQuerySchema }), asyncHandler(orderController.listOrders));
orderRoutes.post("/", requireRoles("customer", "admin"), validateRequest({ body: createOrderBodySchema }), idempotency("POST /orders"), asyncHandler(orderController.createOrder));
orderRoutes.post("/payments/momo", requireRoles("customer", "admin"), validateRequest({ body: createMomoPaymentBodySchema }), idempotency("POST /orders/payments/momo"), asyncHandler(orderController.createMomoPayment));
orderRoutes.post("/payments/momo/webhook/mock", requireRoles("admin"), validateRequest({ body: momoWebhookMockBodySchema }), asyncHandler(orderController.mockMomoWebhook));
orderRoutes.get("/complaints/list", requireRoles("customer", "partner", "admin"), validateRequest({ query: complaintListQuerySchema }), asyncHandler(orderController.listComplaints));
orderRoutes.post("/complaints/upload-url", requireRoles("customer", "partner", "admin"), validateRequest({ body: complaintUploadBodySchema }), asyncHandler(orderController.complaintUploadUrl));
orderRoutes.post("/complaints/:id/respond", requireRoles("partner"), validateRequest({ params: uuidParamSchema, body: respondComplaintBodySchema }), asyncHandler(orderController.respondComplaint));
orderRoutes.post("/complaints", requireRoles("customer", "admin"), validateRequest({ body: createComplaintBodySchema }), idempotency("POST /orders/complaints"), asyncHandler(orderController.createComplaint));
orderRoutes.patch("/complaints/:id", requireRoles("partner", "admin"), validateRequest({ params: uuidParamSchema, body: updateComplaintBodySchema }), asyncHandler(orderController.updateComplaint));
orderRoutes.get("/chat/unread", requireRoles("customer", "partner"), asyncHandler(orderController.unreadMessages));
orderRoutes.get("/:id/cancel-preview", requireRoles("customer"), validateRequest({ params: uuidParamSchema }), asyncHandler(orderController.previewCancel));
orderRoutes.post("/:id/cancel", requireRoles("customer"), validateRequest({ params: uuidParamSchema, body: cancelOrderBodySchema }), asyncHandler(orderController.cancelOrder));
orderRoutes.get("/:id/messages", requireRoles("customer", "partner", "admin"), validateRequest({ params: uuidParamSchema }), asyncHandler(orderController.listMessages));
orderRoutes.post("/:id/messages", requireRoles("customer", "partner"), validateRequest({ params: uuidParamSchema, body: chatMessageBodySchema }), asyncHandler(orderController.sendMessage));
orderRoutes.post("/:id/messages/read", requireRoles("customer", "partner"), validateRequest({ params: uuidParamSchema }), asyncHandler(orderController.markMessagesRead));
orderRoutes.post("/:id/confirm-payment", requireRoles("customer", "admin"), validateRequest({ params: uuidParamSchema, body: confirmPaymentBodySchema }), asyncHandler(orderController.confirmPayment));
orderRoutes.post("/:id/payments/momo/refresh", requireRoles("customer", "admin"), validateRequest({ params: uuidParamSchema }), asyncHandler(orderController.refreshMomoPayment));
orderRoutes.get("/:id/payments/momo/status", requireRoles("customer", "admin"), validateRequest({ params: uuidParamSchema }), asyncHandler(orderController.pollMomoPayment));
orderRoutes.get("/:id", requireRoles("customer", "partner", "admin"), validateRequest({ params: uuidParamSchema }), asyncHandler(orderController.getOrder));
orderRoutes.patch("/:id/status", requireRoles("partner", "admin"), validateRequest({ params: uuidParamSchema, body: updateOrderStatusBodySchema }), asyncHandler(orderController.updateOrderStatus));
orderRoutes.post("/reviews", requireRoles("customer", "admin"), validateRequest({ body: createReviewBodySchema }), asyncHandler(orderController.createReview));
