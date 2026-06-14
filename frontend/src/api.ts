const BASE = process.env.EXPO_PUBLIC_BACKEND_URL;
const API = `${BASE}/api`;

export type Clip = {
  id: string;
  name: string;
  duration_sec: number;
  captured_at: string;
  status: "pending" | "reviewed" | "uploaded";
  detected_objects: string[];
  scene: string;
  confidence: number;
  hue: number;
  file_size_mb: number;
  trim_start: number;
  trim_end: number;
  sensitive_marked: boolean;
  deidentified: boolean;
  contributor_id: string;
};

export type Stats = {
  total_hours: number;
  effective_hours: number;
  total_clips: number;
  counts: { pending: number; reviewed: number; uploaded: number };
  activity: { date: string; seconds: number }[];
  top_objects: { name: string; count: number }[];
};

export type Profile = {
  id: string;
  name: string;
  handle: string;
  device: string;
  rank: string;
  clips: number;
};

async function req<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  createClip: (body: {
    duration_sec: number;
    detected_objects?: string[];
    scene?: string;
    confidence?: number;
    hue?: number;
  }) => req<Clip>("/clips", { method: "POST", body: JSON.stringify(body) }),

  listClips: (status?: string) =>
    req<Clip[]>(`/clips${status && status !== "all" ? `?status=${status}` : ""}`),

  getClip: (id: string) => req<Clip>(`/clips/${id}`),

  updateClip: (id: string, body: Partial<Clip>) =>
    req<Clip>(`/clips/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  deleteClip: (id: string) =>
    req<{ deleted: boolean }>(`/clips/${id}`, { method: "DELETE" }),

  uploadClips: (clip_ids: string[]) =>
    req<{ uploaded: number }>("/clips/upload", {
      method: "POST",
      body: JSON.stringify({ clip_ids }),
    }),

  stats: () => req<Stats>("/stats"),
  profile: () => req<Profile>("/profile"),
  seed: () => req<{ seeded: number }>("/seed", { method: "POST" }),
};
