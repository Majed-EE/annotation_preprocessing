import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, clearToken, setToken, User } from "@/src/api";

type AuthState = {
  user: User | null;
  loading: boolean;
  signup: (email: string, password: string, fullName?: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const me = await api.me();
        setUser(me);
      } catch {
        await clearToken();
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const signup = useCallback(async (email: string, password: string, fullName?: string) => {
    const { access_token } = await api.signup({ email, password, full_name: fullName });
    await setToken(access_token);
    const me = await api.me();
    setUser(me);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const { access_token } = await api.login({ email, password });
    await setToken(access_token);
    const me = await api.me();
    setUser(me);
  }, []);

  const logout = useCallback(async () => {
    await clearToken();
    setUser(null);
  }, []);

  return (
    <Ctx.Provider value={{ user, loading, signup, login, logout }}>{children}</Ctx.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
