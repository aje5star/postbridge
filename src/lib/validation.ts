import { z } from "zod";
import { PLATFORMS, type PlatformId } from "./platforms";
import type { PostContent, ValidationIssue } from "./publishers/types";

/* ----------------------------- auth schemas ----------------------------- */
export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);
export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(200, "Password is too long.")
  .regex(/[a-zA-Z]/, "Use at least one letter.")
  .regex(/[0-9]/, "Use at least one number.");

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your name.").max(80),
  email: emailSchema,
  password: passwordSchema,
  workspaceName: z.string().trim().max(60).optional().default(""),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: "You must accept the Terms and Privacy Policy." }) }),
  website: z.string().max(0).optional(), // honeypot field
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(200),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({ token: z.string().min(10), password: passwordSchema });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password."),
  newPassword: passwordSchema,
});

export const profileSchema = z.object({
  fullName: z.string().trim().min(1, "Enter your name.").max(80),
  company: z.string().trim().max(80).optional().default(""),
  timezone: z.string().trim().max(64).optional().default("UTC"),
  theme: z.enum(["dark", "light"]).optional(),
});

export const workspaceSchema = z.object({
  name: z.string().trim().min(2, "Workspace name must be at least 2 characters.").max(60),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(80),
  email: emailSchema,
  subject: z.string().trim().min(3, "Add a subject.").max(120),
  message: z.string().trim().min(10, "Write at least 10 characters.").max(4000),
  website: z.string().max(0).optional(), // honeypot
});

/* ----------------------------- composer schemas ----------------------------- */
export const LINK_URL_REGEX = /^https?:\/\/[^\s]+$/i;

export const destinationInputSchema = z.object({
  socialAccountId: z.string().min(1),
  caption: z.string().max(120000).optional(),
});

export const postInputSchema = z.object({
  title: z.string().trim().max(160).optional().default(""),
  baseCaption: z.string().max(120000).optional().default(""),
  linkUrl: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || LINK_URL_REGEX.test(v), "Link must start with http:// or https://"),
  status: z.enum(["draft", "schedule", "publish"]),
  scheduledFor: z.string().datetime({ offset: true, message: "Use a valid date and time." }).optional().nullable(),
  timezone: z.string().max(64).optional().default("UTC"),
  destinations: z.array(destinationInputSchema).max(30).optional().default([]),
  mediaIds: z.array(z.string()).max(20).optional().default([]),
});
export type PostInput = z.infer<typeof postInputSchema>;

/* ----------------------------- content validation ----------------------------- */
export function validateContentForPlatform(platform: PlatformId, content: PostContent): ValidationIssue[] {
  const meta = PLATFORMS[platform];
  const issues: ValidationIssue[] = [];
  const caption = content.caption ?? "";
  const title = (content.title ?? "").trim();

  if (!caption.trim() && content.media.length === 0 && !meta.requiresTitle) {
    issues.push({ code: "empty", message: `${meta.name}: add text or media.`, severity: "error" });
  }
  if (caption.length > meta.charLimit) {
    issues.push({
      code: "caption_too_long",
      message: `${meta.name}: text is ${caption.length} characters. The limit is ${meta.charLimit}.`,
      severity: "error",
    });
  }
  if (meta.requiresTitle && !title) {
    issues.push({ code: "title_required", message: `${meta.name}: a title is required.`, severity: "error" });
  }
  if (meta.titleLimit && title.length > meta.titleLimit) {
    issues.push({ code: "title_too_long", message: `${meta.name}: title must be ${meta.titleLimit} characters or fewer.`, severity: "error" });
  }
  if (meta.requiresMedia && content.media.length === 0) {
    issues.push({ code: "media_required", message: `${meta.name}: this platform requires an image or video.`, severity: "error" });
  }
  if (content.media.length > meta.maxMedia) {
    issues.push({ code: "too_many_media", message: `${meta.name}: up to ${meta.maxMedia} media file(s) per post.`, severity: "error" });
  }
  const images = content.media.filter((m) => m.kind === "image");
  const videos = content.media.filter((m) => m.kind === "video");
  if (images.length > 0 && !meta.supportsImages) {
    issues.push({ code: "images_not_supported", message: `${meta.name}: image posts are not supported by this integration.`, severity: "error" });
  }
  if (videos.length > 0 && !meta.supportsVideo) {
    issues.push({ code: "video_not_supported", message: `${meta.name}: video posts are not supported by this integration.`, severity: "error" });
  }
  if (images.length > 0 && videos.length > 0) {
    issues.push({ code: "mixed_media", message: `${meta.name}: use either images or one video, not both.`, severity: "error" });
  }
  if (videos.length > 1) {
    issues.push({ code: "too_many_videos", message: `${meta.name}: only one video can be attached.`, severity: "error" });
  }
  for (const m of images) {
    if (!meta.imageMimeTypes.includes(m.mimeType)) {
      issues.push({ code: "image_type", message: `${meta.name}: ${m.fileName} has an unsupported image format.`, severity: "error" });
    }
    if (m.sizeBytes > meta.maxImageMb * 1024 * 1024) {
      issues.push({ code: "image_size", message: `${meta.name}: ${m.fileName} is larger than ${meta.maxImageMb} MB.`, severity: "error" });
    }
  }
  for (const m of videos) {
    if (!meta.videoMimeTypes.includes(m.mimeType)) {
      issues.push({ code: "video_type", message: `${meta.name}: ${m.fileName} has an unsupported video format.`, severity: "error" });
    }
    if (m.sizeBytes > meta.maxVideoMb * 1024 * 1024) {
      issues.push({ code: "video_size", message: `${meta.name}: ${m.fileName} is larger than ${meta.maxVideoMb} MB.`, severity: "error" });
    }
  }
  if (platform === "telegram" && content.media.length > 0 && caption.length > 1024) {
    issues.push({ code: "telegram_caption", message: "Telegram: captions with media can be at most 1024 characters.", severity: "error" });
  }
  return issues;
}

export const MAX_UPLOAD_BYTES_HARD_LIMIT = 200 * 1024 * 1024; // Pro plan ceiling; plan limits may be lower
