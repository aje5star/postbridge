import type { IconType } from "react-icons";
import {
  SiFacebook,
  SiInstagram,
  SiTiktok,
  SiReddit,
  SiThreads,
  SiPinterest,
  SiYoutube,
  SiX,
  SiTelegram,
  SiMedium,
  SiBluesky,
} from "react-icons/si";
import { FaLinkedin } from "react-icons/fa6";
import { PLATFORMS, type PlatformId } from "@/lib/platforms";

const ICONS: Record<PlatformId, IconType> = {
  facebook: SiFacebook,
  instagram: SiInstagram,
  tiktok: SiTiktok,
  reddit: SiReddit,
  threads: SiThreads,
  linkedin: FaLinkedin,
  pinterest: SiPinterest,
  youtube: SiYoutube,
  x: SiX,
  telegram: SiTelegram,
  medium: SiMedium,
  bluesky: SiBluesky,
};

export function PlatformIcon({ platform, size = 18, className = "" }: { platform: PlatformId; size?: number; className?: string }) {
  const Icon = ICONS[platform];
  if (!Icon) return null;
  return <Icon size={size} className={className} aria-hidden="true" />;
}

/** Platform brand tile with a tinted background. */
export function PlatformBadge({ platform, size = 40, iconSize = 18, rounded = "rounded-xl" }: { platform: PlatformId; size?: number; iconSize?: number; rounded?: string }) {
  const meta = PLATFORMS[platform];
  if (!meta) return null;
  const lightIcon = ["threads", "medium", "x"].includes(platform);
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${rounded} border`}
      style={{
        width: size,
        height: size,
        backgroundColor: `color-mix(in srgb, ${platform === "threads" || platform === "medium" || platform === "x" ? "#8b93b5" : meta.color} 18%, transparent)`,
        borderColor: `color-mix(in srgb, ${platform === "threads" || platform === "medium" || platform === "x" ? "#8b93b5" : meta.color} 38%, transparent)`,
        color: platform === "threads" || platform === "medium" || platform === "x" ? "var(--fg)" : meta.color,
      }}
      title={meta.name}
    >
      <PlatformIcon platform={platform} size={iconSize} />
      <span className="sr-only">{meta.name}</span>
      {lightIcon ? null : null}
    </span>
  );
}
