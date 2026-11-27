import { Router } from "express";
import { profileController } from "../controllers/profileController";
import { validateRequest } from "../middlewares/validateRequest";
import { charityOnboardingBodySchema, partnerOnboardingBodySchema } from "../schemas/onboardingSchemas";
import { updateProfileBodySchema } from "../schemas/profileSchemas";
import { deleteAccountBodySchema } from "../services/accountDeletionService";
import { asyncHandler } from "../utils/asyncHandler";

export const profileRoutes = Router();

profileRoutes.get("/me", asyncHandler(profileController.getMe));
profileRoutes.patch("/me", validateRequest({ body: updateProfileBodySchema }), asyncHandler(profileController.updateMe));
profileRoutes.get("/me/delete-check", asyncHandler(profileController.checkAccountDeletion));
profileRoutes.post("/me/delete", validateRequest({ body: deleteAccountBodySchema }), asyncHandler(profileController.deleteAccount));
profileRoutes.post(
  "/onboarding/partner",
  validateRequest({ body: partnerOnboardingBodySchema }),
  asyncHandler(profileController.submitPartnerOnboarding)
);
profileRoutes.post(
  "/onboarding/charity",
  validateRequest({ body: charityOnboardingBodySchema }),
  asyncHandler(profileController.submitCharityOnboarding)
);
