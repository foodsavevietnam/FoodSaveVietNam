import { Router } from "express";
import { profileController } from "../controllers/profileController";
import { asyncHandler } from "../utils/asyncHandler";
import { validateRequest } from "../middlewares/validateRequest";
import { charityOnboardingBodySchema, partnerOnboardingBodySchema } from "../schemas/onboardingSchemas";
import { updateProfileBodySchema } from "../schemas/profileSchemas";

export const profileRoutes = Router();

profileRoutes.get("/me", asyncHandler(profileController.getMe));
profileRoutes.patch("/me", validateRequest({ body: updateProfileBodySchema }), asyncHandler(profileController.updateMe));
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
