import { storage } from "@/src/utils/storage";

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL;
const API = `${BASE}/api`;
const TOKEN_KEY = "aoe_token";

export type Clip = {
  id: string;
  owner_id: string;
  name: string;
  duration_sec: number;
  captured_at: string;
  status: "local" | "reviewed" | "uploaded";
  detected_objects: string[];
  scene: string;
  thumbnail_b64: string | null;
  local_uri: string | null;
  hue: number;
  file_size_mb: number;
  trim_start: number;
  trim_end: number;
  sensitive_marked: boolean;
  deidentified: boolean;
};

export type Stats = {
  total_hours: number;
  effective_hours: number;
  total_clips: number;
  counts: { local: number; reviewed: number; uploaded: number };
  activity: { date: string; seconds: number }[];
  top_objects: { name: string; count: number }[];
};

export type Profile = {
  id: string;
  name: string;
  email: string;
  handle: string;
  role: string;
  rank: string;
  clips: number;
};

export type User = {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  created_at: string;
};

export async function getToken(): Promise<string> {
  return (await storage.secureGet(TOKEN_KEY, "")) || "";
}
export async function setToken(token: string): Promise<void> {
  await storage.secureSet(TOKEN_KEY, token);
}
export async function clearToken(): Promise<void> {
  await storage.secureRemove(TOKEN_KEY);
}

async function req<T>(path: string, options: RequestInit = {}, auth = true): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };
  if (auth) {
    const token = await getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`${API}${path}`, { ...options, headers });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const j = await res.json();
      detail = j.detail || detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  if (res.status === 204) return null as T;
  return res.json() as Promise<T>;
}

export const api = {
  // ---- auth ----
  signup: (body: { email: string; password: string; full_name?: string }) =>
    req<{ access_token: string }>("/auth/signup", { method: "POST", body: JSON.stringify(body) }, false),
  login: (body: { email: string; password: string }) =>
    req<{ access_token: string }>("/auth/login", { method: "POST", body: JSON.stringify(body) }, false),
  me: () => req<User>("/auth/me"),

  // ---- clips ----
  createClip: (body: {
    duration_sec: number;
    captured_at?: string;
    detected_objects?: string[];
    scene?: string;
    thumbnail_b64?: string;
    local_uri?: string;
    hue?: number;
    file_size_mb?: number;
  }) => req<Clip>("/clips", { method: "POST", body: JSON.stringify(body) }),

  listClips: (status?: string) =>
    req<Clip[]>(`/clips${status && status !== "all" ? `?status=${status}` : ""}`),
  getClip: (id: string) => req<Clip>(`/clips/${id}`),
  updateClip: (id: string, body: Partial<Clip>) =>
    req<Clip>(`/clips/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteClip: (id: string) => req<{ deleted: boolean }>(`/clips/${id}`, { method: "DELETE" }),
  uploadClips: (clip_ids: string[]) =>
    req<{ uploaded: number }>("/clips/upload", { method: "POST", body: JSON.stringify({ clip_ids }) }),

  stats: () => req<Stats>("/stats"),
  profile: () => req<Profile>("/profile"),
};
