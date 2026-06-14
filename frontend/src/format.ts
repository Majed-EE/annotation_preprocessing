import { colors } from "@/src/theme";

export const STATUS_META: Record<
  string,
  { label: string; color: string; bg: string; icon: string }
> = {
  pending: { label: "Pending", color: colors.warning, bg: "#3a3206", icon: "time-outline" },
  reviewed: { label: "Reviewed", color: colors.info, bg: "#0a2a33", icon: "eye-outline" },
  uploaded: { label: "Uploaded", color: colors.success, bg: "#0b2e12", icon: "cloud-done-outline" },
};

export function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m.toString().padStart(2, "0")}:${r.toString().padStart(2, "0")}`;
}

export function fmtDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export function fmtTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}
