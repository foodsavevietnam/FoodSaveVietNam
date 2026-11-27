export type VolunteerStage = "pickup" | "distribute";
export type VolunteerDutyRole = "pickup" | "distribute" | "both";

export interface VolunteerProfile {
  id: string;
  charity_id: string;
  charity_name?: string | null;
  full_name: string;
  email: string;
  phone?: string | null;
  vehicle?: string | null;
  zones?: string[];
  schedule?: string | null;
  duty_role?: VolunteerDutyRole;
  avatar_url?: string | null;
  active?: boolean;
  is_active?: boolean;
  status: string;
  runs?: number;
  kg_collected?: number;
  rating?: number;
}

export interface VolunteerChoice {
  id: string;
  charity_id: string;
  charity_name?: string | null;
  full_name: string;
  status?: string;
}

export interface VolunteerOtpVerifyResult {
  needs_selection?: boolean;
  selection_token?: string;
  volunteers?: VolunteerChoice[];
  token?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_expires_in?: number;
  volunteer?: VolunteerProfile;
}

export interface VolunteerSessionResult {
  token: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_expires_in?: number;
  volunteer?: VolunteerProfile;
}

export interface VolunteerTaskStore {
  id?: string;
  name: string;
  address?: string | null;
  district?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone?: string | null;
}

export interface VolunteerTaskItem {
  id: string;
  donation_id?: string;
  donation_code: string;
  title?: string | null;
  quantity?: number | null;
  unit?: string | null;
  weight_kg?: number | null;
  status: string;
  stage?: VolunteerStage;
  pickup_code?: string | null;
  pickup_deadline?: string | null;
  done_at?: string | null;
  completed_at?: string | null;
  store?: VolunteerTaskStore | null;
  stores?: VolunteerTaskStore | null;
  destination_address?: string | null;
  destination_lat?: number | null;
  destination_lng?: number | null;
  photos_count?: number;
  created_at?: string;
}

export interface VolunteerProofPhotoPayload {
  stage: VolunteerStage;
  photo_url: string;
  taken_at?: string;
  lat?: number;
  lng?: number;
  blur_score?: number;
  brightness?: number;
}

export interface QueuedProofPhoto {
  id: string;
  taskId: string;
  stage: VolunteerStage;
  localUri: string;
  contentType: "image/jpeg" | "image/png" | "image/webp";
  takenAt: string;
  lat?: number;
  lng?: number;
  blurScore?: number;
  brightness?: number;
  retries: number;
  lastError?: string | null;
  createdAt: string;
}
