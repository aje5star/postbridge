export type PlanLimits = {
  key: "free" | "pro";
  name: string;
  tagline: string;
  priceMonthly: number;
  priceYearly: number;
  maxWorkspaces: number;
  maxSocialAccounts: number;
  maxPublishesPerMonth: number;
  maxMediaPerPost: number;
  maxUploadMb: number;
  aiAssistant: boolean;
  aiGenerationsPerMonth: number;
  videoClipper: boolean;
  clipsPerMonth: number;
  advancedScheduling: boolean;
  advancedAnalytics: boolean;
  prioritySupport: boolean;
  features: string[];
};

export const DEFAULT_PLANS: Record<"free" | "pro", PlanLimits> = {
  free: {
    key: "free",
    name: "Free",
    tagline: "For getting started with cross-posting.",
    priceMonthly: 0,
    priceYearly: 0,
    maxWorkspaces: 1,
    maxSocialAccounts: 3,
    maxPublishesPerMonth: 20,
    maxMediaPerPost: 4,
    maxUploadMb: 25,
    aiAssistant: false,
    aiGenerationsPerMonth: 0,
    videoClipper: false,
    clipsPerMonth: 0,
    advancedScheduling: false,
    advancedAnalytics: false,
    prioritySupport: false,
    features: [
      "1 private workspace",
      "Up to 3 connected social profiles",
      "20 publishing actions per month",
      "Basic post composer",
      "Image and short video uploads",
      "Draft management",
      "Basic scheduling",
      "Publishing history",
    ],
  },
  pro: {
    key: "pro",
    name: "Pro",
    tagline: "For creators and teams who publish every day.",
    priceMonthly: 19,
    priceYearly: 190,
    maxWorkspaces: 5,
    maxSocialAccounts: 10,
    maxPublishesPerMonth: 300,
    maxMediaPerPost: 10,
    maxUploadMb: 200,
    aiAssistant: true,
    aiGenerationsPerMonth: 100,
    videoClipper: true,
    clipsPerMonth: 50,
    advancedScheduling: true,
    advancedAnalytics: true,
    prioritySupport: true,
    features: [
      "Up to 10 connected social profiles",
      "300 publishing actions per month",
      "Advanced scheduling (queue slots, best-time hints)",
      "More workspaces (up to 5)",
      "AI-assisted content",
      "Video clipper: cut long videos into short reels",
      "Auto-captured highlights for reels",
      "Advanced analytics",
      "Priority support",
      "Larger uploads up to 200 MB",
    ],
  },
};

export type PlatformSettingKey = "plan_free" | "plan_pro";

export const SETTING_DESCRIPTIONS: Record<string, string> = {
  plan_free: "Entitlements for the Free plan (JSON). Editable from the admin panel.",
  plan_pro: "Entitlements for the Pro plan (JSON). Editable from the admin panel.",
};
