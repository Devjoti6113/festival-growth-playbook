// Normalised CampusFest dataset. Timestamps are IST wall-clock ISO strings "YYYY-MM-DDTHH:mm:ss".
export type EventInfo = {
  event_name: string;
  history_start: string;
  history_end: string;
  event_starts_at: string;
  event_ends_at: string;
  timezone: string;
  currency: string;
};
export type Target = {
  effective_at: string;
  identified_external_people_goal: number;
  registration_goal: number;
  unique_external_visitors_goal: number;
  marketing_budget_inr: number;
  target_version: string;
};
export type CampaignStatus = "active" | "paused" | "stopped";
export type Campaign = {
  campaign_id: string;
  campaign_name: string;
  channel: string;
  target_audience: string;
  objective: string;
  owner_id: string;
  owner_name: string;
  created_at: string;
  planned_start_at: string;
  planned_end_at: string;
  status?: CampaignStatus;
  planned_budget_inr?: number | null;
};
export type Daily = {
  activity_id: string;
  campaign_id: string;
  activity_date: string; // YYYY-MM-DD
  impressions: number;
  clicks: number;
  reported_reach: number;
  landing_page_sessions: number;
  registration_starts: number;
  marketing_spend_inr: number;
  platform: string;
};
export type Person = {
  person_id: string;
  person_type: string;
  first_seen_at: string;
  first_touch_source: string;
  first_campaign_id: string | null;
};
export type Interaction = {
  interaction_id: string;
  person_id: string;
  campaign_id: string | null;
  occurred_at: string;
  event_type: string;
};
export type Registration = {
  registration_id: string;
  person_id: string;
  campaign_id: string | null;
  registered_at: string;
};
export type RegHistory = {
  history_id: string;
  registration_id: string;
  person_id: string;
  effective_at: string;
  status: string;
};
export type Checkin = {
  event_id: string;
  person_id: string;
  registration_id: string | null;
  campaign_id: string | null;
  occurred_at: string;
  result: string;
  verification: string;
  source: string;
};
export type Dataset = {
  event: EventInfo;
  targets: Target[];
  campaigns: Campaign[];
  daily: Daily[];
  people: Person[];
  interactions: Interaction[];
  registrations: Registration[];
  history: RegHistory[];
  checkins: Checkin[];
};
export type SheetKey = Exclude<keyof Dataset, "event"> | "event";
export const SHEET_KEYS: SheetKey[] = [
  "event", "targets", "campaigns", "daily", "people", "interactions", "registrations", "history", "checkins",
];
export const SHEET_LABELS: Record<SheetKey, string> = {
  event: "Event",
  targets: "Targets",
  campaigns: "Campaigns",
  daily: "Daily Marketing",
  people: "People",
  interactions: "Interest and Engagement",
  registrations: "Registrations",
  history: "Registration History",
  checkins: "Check-ins",
};
