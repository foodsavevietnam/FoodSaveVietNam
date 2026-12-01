import type { Request, Response } from "express";
import type { CharityOnboardingBody, PartnerOnboardingBody } from "../schemas/onboardingSchemas";
import type { UpdateProfileBody } from "../schemas/profileSchemas";
import { accountDeletionService, type DeleteAccountBody } from "../services/accountDeletionService";
import { onboardingService } from "../services/onboardingService";
import { profileService } from "../services/profileService";
import { getActor } from "../utils/requestContext";
import { sendSuccess } from "../utils/response";

export const profileController = {
  async getMe(req: Request, res: Response): Promise<void> {
    const actor = getActor(req);
    const profile = await profileService.getProfile(actor.userId);
    sendSuccess(res, profile);
  },

  async updateMe(req: Request, res: Response): Promise<void> {
    const actor = getActor(req);
    const body = req.validated?.body as UpdateProfileBody;
    const profile = await profileService.updateProfile(actor.userId, body);
    sendSuccess(res, profile);
  },

  async checkAccountDeletion(req: Request, res: Response): Promise<void> {
    const actor = getActor(req);
    const eligibility = await accountDeletionService.getDeletionEligibility(actor.userId, actor.role);
    sendSuccess(res, eligibility);
  },

  async deleteAccount(req: Request, res: Response): Promise<void> {
    const actor = getActor(req);
    const body = req.validated?.body as DeleteAccountBody;
    const result = await accountDeletionService.deleteMyAccount(actor.userId, actor.role, body);
    sendSuccess(res, result);
  },

  async submitPartnerOnboarding(req: Request, res: Response): Promise<void> {
    const actor = getActor(req);
    const body = req.validated?.body as PartnerOnboardingBody;
    const result = await onboardingService.submitPartnerOnboarding(
      {
        id: actor.userId,
        email: actor.profile.email ?? req.user?.email ?? null,
        role: actor.role,
        status: actor.profile.status
      },
      body
    );
    sendSuccess(res, result);
  },

  async submitCharityOnboarding(req: Request, res: Response): Promise<void> {
    const actor = getActor(req);
    const body = req.validated?.body as CharityOnboardingBody;
    const result = await onboardingService.submitCharityOnboarding(
      {
        id: actor.userId,
        email: actor.profile.email ?? req.user?.email ?? null,
        role: actor.role,
        status: actor.profile.status
      },
      body
    );
    sendSuccess(res, result);
  }
};
