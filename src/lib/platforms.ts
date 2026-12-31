/**
 * Shared platform catalog (safe for client and server).
 * Limits here are used for composer validation and previews. Publishing
 * adapters call each network's live API.
 */
export type PlatformId =
  | "facebook"
  | "instagram"
  | "tiktok"
  | "reddit"
  | "threads"
  | "linkedin"
  | "pinterest"
  | "youtube"
  | "x"
  | "telegram"
  | "medium"
  | "bluesky";

export type PlatformMeta = {
  id: PlatformId;
  name: string;
  color: string;
  category: "Social network" | "Video" | "Community" | "Blog" | "Messaging";
  charLimit: number;
  titleLimit?: number;
  requiresTitle?: boolean;
  requiresMedia?: boolean;
  supportsImages: boolean;
  supportsVideo: boolean;
  imageMimeTypes: string[];
  videoMimeTypes: string[];
  maxImageMb: number;
  maxVideoMb: number;
  maxMedia: number;
  supportsLink: boolean;
  hashtagsUseful: boolean;
  connectionMethod: "oauth" | "credentials";
  clientIdEnv?: string;
  clientSecretEnv?: string;
  credentialHint?: string;
  /** Numbered steps shown in the connect dialog for app-login platforms. */
  setupSteps?: string[];
  /** Link to the page where the user gets the login details. */
  credentialHelp?: { label: string; url: string };
  description: string;
  docsUrl: string;
};

export const PLATFORMS: Record<PlatformId, PlatformMeta> = {
  facebook: {
    id: "facebook",
    name: "Facebook",
    color: "#1877F2",
    category: "Social network",
    charLimit: 63206,
    supportsImages: true,
    supportsVideo: true,
    imageMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    videoMimeTypes: ["video/mp4", "video/quicktime"],
    maxImageMb: 25,
    maxVideoMb: 500,
    maxMedia: 10,
    supportsLink: true,
    hashtagsUseful: true,
    connectionMethod: "oauth",
    clientIdEnv: "META_APP_ID",
    clientSecretEnv: "META_APP_SECRET",
    description: "Publish to Facebook Pages you manage.",
    docsUrl: "https://developers.facebook.com/docs/pages-api/posts",
  },
  instagram: {
    id: "instagram",
    name: "Instagram",
    color: "#E4405F",
    category: "Social network",
    charLimit: 2200,
    supportsImages: true,
    supportsVideo: true,
    imageMimeTypes: ["image/jpeg", "image/png"],
    videoMimeTypes: ["video/mp4", "video/quicktime"],
    maxImageMb: 8,
    maxVideoMb: 100,
    maxMedia: 10,
    requiresMedia: true,
    supportsLink: false,
    hashtagsUseful: true,
    connectionMethod: "oauth",
    clientIdEnv: "META_APP_ID",
    clientSecretEnv: "META_APP_SECRET",
    description: "Publish photos, videos and Reels to Instagram business accounts.",
    docsUrl: "https://developers.facebook.com/docs/instagram-platform/content-publishing",
  },
  tiktok: {
    id: "tiktok",
    name: "TikTok",
    color: "#25F4EE",
    category: "Video",
    charLimit: 2200,
    requiresMedia: true,
    supportsImages: false,
    supportsVideo: true,
    imageMimeTypes: [],
    videoMimeTypes: ["video/mp4", "video/quicktime"],
    maxImageMb: 0,
    maxVideoMb: 200,
    maxMedia: 1,
    supportsLink: false,
    hashtagsUseful: true,
    connectionMethod: "oauth",
    clientIdEnv: "TIKTOK_CLIENT_KEY",
    clientSecretEnv: "TIKTOK_CLIENT_SECRET",
    description: "Publish videos through the TikTok Content Posting API.",
    docsUrl: "https://developers.tiktok.com/doc/content-posting-api-get-started",
  },
  reddit: {
    id: "reddit",
    name: "Reddit",
    color: "#FF4500",
    category: "Community",
    charLimit: 40000,
    titleLimit: 300,
    requiresTitle: true,
    supportsImages: false,
    supportsVideo: false,
    imageMimeTypes: [],
    videoMimeTypes: [],
    maxImageMb: 0,
    maxVideoMb: 0,
    maxMedia: 0,
    supportsLink: true,
    hashtagsUseful: false,
    connectionMethod: "oauth",
    clientIdEnv: "REDDIT_CLIENT_ID",
    clientSecretEnv: "REDDIT_CLIENT_SECRET",
    description: "Submit text or link posts to a subreddit you choose.",
    docsUrl: "https://www.reddit.com/dev/api/",
  },
  threads: {
    id: "threads",
    name: "Threads",
    color: "#FFFFFF",
    category: "Social network",
    charLimit: 500,
    supportsImages: true,
    supportsVideo: true,
    imageMimeTypes: ["image/jpeg", "image/png", "image/webp"],
    videoMimeTypes: ["video/mp4", "video/quicktime"],
    maxImageMb: 8,
    maxVideoMb: 500,
    maxMedia: 10,
    supportsLink: true,
    hashtagsUseful: true,
    connectionMethod: "oauth",
    clientIdEnv: "THREADS_APP_ID",
    clientSecretEnv: "THREADS_APP_SECRET",
    description: "Publish text, image and video posts to Threads.",
    docsUrl: "https://developers.facebook.com/docs/threads/posts",
  },
  linkedin: {
    id: "linkedin",
    name: "LinkedIn",
    color: "#0A66C2",
    category: "Social network",
    charLimit: 3000,
    supportsImages: true,
    supportsVideo: false,
    imageMimeTypes: ["image/jpeg", "image/png", "image/gif"],
    videoMimeTypes: [],
    maxImageMb: 10,
    maxVideoMb: 0,
    maxMedia: 9,
    supportsLink: true,
    hashtagsUseful: true,
    connectionMethod: "oauth",
    clientIdEnv: "LINKEDIN_CLIENT_ID",
    clientSecretEnv: "LINKEDIN_CLIENT_SECRET",
    description: "Share text and image posts as a LinkedIn member.",
    docsUrl: "https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api",
  },
  pinterest: {
    id: "pinterest",
    name: "Pinterest",
    color: "#BD081C",
    category: "Social network",
    charLimit: 500,
    titleLimit: 100,
    requiresMedia: true,
    supportsImages: true,
    supportsVideo: false,
    imageMimeTypes: ["image/jpeg", "image/png", "image/webp"],
    videoMimeTypes: [],
    maxImageMb: 20,
    maxVideoMb: 0,
    maxMedia: 1,
    supportsLink: true,
    hashtagsUseful: true,
    connectionMethod: "oauth",
    clientIdEnv: "PINTEREST_CLIENT_ID",
    clientSecretEnv: "PINTEREST_CLIENT_SECRET",
    description: "Create Pins on a board you own.",
    docsUrl: "https://developers.pinterest.com/docs/api/v5/pins-create/",
  },
  youtube: {
    id: "youtube",
    name: "YouTube",
    color: "#FF0000",
    category: "Video",
    charLimit: 5000,
    titleLimit: 100,
    requiresTitle: true,
    requiresMedia: true,
    supportsImages: false,
    supportsVideo: true,
    imageMimeTypes: [],
    videoMimeTypes: ["video/mp4", "video/quicktime"],
    maxImageMb: 0,
    maxVideoMb: 500,
    maxMedia: 1,
    supportsLink: false,
    hashtagsUseful: true,
    connectionMethod: "oauth",
    clientIdEnv: "GOOGLE_CLIENT_ID",
    clientSecretEnv: "GOOGLE_CLIENT_SECRET",
    description: "Upload videos to your YouTube channel.",
    docsUrl: "https://developers.google.com/youtube/v3/guides/uploading_a_video",
  },
  x: {
    id: "x",
    name: "X",
    color: "#E7E9EA",
    category: "Social network",
    charLimit: 280,
    supportsImages: true,
    supportsVideo: true,
    imageMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    videoMimeTypes: ["video/mp4"],
    maxImageMb: 5,
    maxVideoMb: 512,
    maxMedia: 4,
    supportsLink: true,
    hashtagsUseful: true,
    connectionMethod: "oauth",
    clientIdEnv: "X_CLIENT_ID",
    clientSecretEnv: "X_CLIENT_SECRET",
    description: "Post to X with OAuth 2.0 PKCE.",
    docsUrl: "https://docs.x.com/x-api/posts/creation",
  },
  telegram: {
    id: "telegram",
    name: "Telegram",
    color: "#26A5E4",
    category: "Messaging",
    charLimit: 4096,
    supportsImages: true,
    supportsVideo: true,
    imageMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    videoMimeTypes: ["video/mp4", "video/quicktime"],
    maxImageMb: 10,
    maxVideoMb: 50,
    maxMedia: 10,
    supportsLink: true,
    hashtagsUseful: true,
    connectionMethod: "credentials",
    credentialHint: "Create a bot with @BotFather, add it as an admin of your channel or group, then enter the bot token and the channel @username, a t.me link, or the chat ID.",
    setupSteps: [
      "Open @BotFather in Telegram, send /newbot, and copy the token it gives you.",
      "Add the bot to your channel or group, then make the bot an admin.",
      "Enter the bot token and the channel @username (for example @mychannel), a t.me link, or the chat ID.",
    ],
    credentialHelp: { label: "Open BotFather", url: "https://t.me/BotFather" },
    description: "Send posts to a Telegram channel or group through your own bot.",
    docsUrl: "https://core.telegram.org/bots/api",
  },
  medium: {
    id: "medium",
    name: "Medium",
    color: "#F0F0F0",
    category: "Blog",
    charLimit: 100000,
    titleLimit: 120,
    requiresTitle: true,
    supportsImages: true,
    supportsVideo: false,
    imageMimeTypes: ["image/jpeg", "image/png", "image/gif"],
    videoMimeTypes: [],
    maxImageMb: 5,
    maxVideoMb: 0,
    maxMedia: 5,
    supportsLink: true,
    hashtagsUseful: false,
    connectionMethod: "credentials",
    credentialHint: "Use a Medium integration token. PostBridge reads your author profile from Medium and checks the token before it saves the account.",
    setupSteps: [
      "Sign in to Medium, then go to Settings → Security and apps → Integration tokens.",
      "Create a token, give it a name, and copy it.",
      "Paste the token here. You do not need to add your author ID.",
    ],
    credentialHelp: { label: "Open Medium settings", url: "https://medium.com/me/settings" },
    description: "Publish articles to your Medium profile.",
    docsUrl: "https://github.com/Medium/medium-api-docs",
  },
  bluesky: {
    id: "bluesky",
    name: "Bluesky",
    color: "#1185FE",
    category: "Social network",
    charLimit: 300,
    supportsImages: true,
    supportsVideo: true,
    imageMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    videoMimeTypes: ["video/mp4"],
    maxImageMb: 1,
    maxVideoMb: 100,
    maxMedia: 4,
    supportsLink: true,
    hashtagsUseful: true,
    connectionMethod: "credentials",
    credentialHint: "Use your Bluesky handle and an app password. PostBridge checks them with Bluesky before it saves the account.",
    setupSteps: [
      "Open Bluesky, then go to Settings → App passwords.",
      "Press Add App Password, create one, and copy the password (it looks like xxxx-xxxx-xxxx-xxxx).",
      "Enter your handle (for example you.bsky.social) and the app password here. Do not use your main password.",
    ],
    credentialHelp: { label: "Open Bluesky app passwords", url: "https://bsky.app/settings/app-passwords" },
    description: "Post to Bluesky through the AT Protocol.",
    docsUrl: "https://docs.bsky.app/docs/tutorials/creating-a-post",
  },
};

export const PLATFORM_LIST: PlatformMeta[] = Object.values(PLATFORMS);

export const PLATFORM_IDS = PLATFORM_LIST.map((p) => p.id);

export function isPlatformId(value: string): value is PlatformId {
  return (PLATFORM_IDS as string[]).includes(value);
}

export function platformLabel(value: unknown): string {
  return typeof value === "string" && isPlatformId(value) ? PLATFORMS[value].name : String(value ?? "");
}

export const ALLOWED_MEDIA_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/quicktime",
  "video/webm",
];

export const EXTENSION_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
};

export const MIME_TO_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};
