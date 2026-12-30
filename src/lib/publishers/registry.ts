import type { PlatformId } from "../platforms";
import { PLATFORM_LIST, PLATFORMS } from "../platforms";
import type { PublisherAdapter } from "./types";
import { FacebookAdapter } from "./facebook";
import { InstagramAdapter } from "./instagram";
import { ThreadsAdapter } from "./threads";
import { LinkedInAdapter } from "./linkedin";
import { PinterestAdapter } from "./pinterest";
import { YouTubeAdapter } from "./youtube";
import { XAdapter } from "./x";
import { TikTokAdapter } from "./tiktok";
import { RedditAdapter } from "./reddit";
import { TelegramAdapter } from "./telegram";
import { MediumAdapter } from "./medium";
import { BlueskyAdapter } from "./bluesky";

const adapters: Record<PlatformId, PublisherAdapter> = {
  facebook: new FacebookAdapter(),
  instagram: new InstagramAdapter(),
  threads: new ThreadsAdapter(),
  linkedin: new LinkedInAdapter(),
  pinterest: new PinterestAdapter(),
  youtube: new YouTubeAdapter(),
  x: new XAdapter(),
  tiktok: new TikTokAdapter(),
  reddit: new RedditAdapter(),
  telegram: new TelegramAdapter(),
  medium: new MediumAdapter(),
  bluesky: new BlueskyAdapter(),
};

export function getAdapter(platform: PlatformId): PublisherAdapter {
  const a = adapters[platform];
  if (!a) throw new Error(`No adapter registered for platform: ${platform}`);
  return a;
}

export type IntegrationStatus = {
  platform: PlatformId;
  name: string;
  connectionMethod: "oauth" | "credentials";
  configured: boolean;
  missing: string[];
  status: "ready" | "setup_required";
};

/** Real, server-side integration readiness. Nothing is ever shown as connected unless a user authorized it. */
export function getIntegrationStatuses(): IntegrationStatus[] {
  return PLATFORM_LIST.map((p) => {
    const adapter = adapters[p.id];
    const missing = adapter.missingConfig();
    const configured = adapter.isConfigured();
    return {
      platform: p.id,
      name: PLATFORMS[p.id].name,
      connectionMethod: p.connectionMethod,
      configured,
      missing,
      status: configured ? "ready" : "setup_required",
    };
  });
}
