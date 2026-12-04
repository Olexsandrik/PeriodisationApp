"use client";

import type { User } from "@supabase/supabase-js";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { initRepositories, resetRepositories } from "@/data";
import { getSupabase } from "@/lib/supabase/client";
import { BottomNav } from "./BottomNav";
import { Loading } from "./ui";

const PUBLIC_PATHS = ["/login", "/auth"];
const isPublicPath = (p: string) => PUBLIC_PATHS.some((x) => p === x || p.startsWith(`${x}/`));

interface AuthState {
  user: User | null;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({ user: null, signOut: async () => {} });
export const useAuth = () => useContext(AuthContext);

/**
 * Тримає сесію Supabase. Для екранів застосунку чекає на користувача й ініціалізує
 * репозиторії під його id; публічні сторінки (/login, /auth/*) рендерить одразу.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sb = getSupabase();
    sb.auth.getUser().then(async ({ data }) => {
      if (data.user) initRepositories(data.user.id);
      // Сесія в cookies є, але сервер її не визнає (акаунт видалено, токен відкликано) —
      // чистимо її локально, інакше proxy й клієнт перекидали б один на одного.
      else await sb.auth.signOut({ scope: "local" }).catch(() => {});
      setUser(data.user ?? null);
      setReady(true);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null;
      if (u) initRepositories(u.id);
      else resetRepositories();
      setUser(u);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const isPublic = isPublicPath(pathname);

  useEffect(() => {
    if (ready && !user && !isPublic) router.replace("/login");
  }, [ready, user, isPublic, router]);

  async function signOut() {
    await getSupabase().auth.signOut();
    resetRepositories();
    setUser(null);
    router.replace("/login");
  }

  let content: ReactNode = children;
  if (!isPublic && (!ready || !user)) content = <Loading />;

  return (
    <AuthContext.Provider value={{ user, signOut }}>
      {content}
      {!isPublic && user && !pathname.startsWith("/onboarding") && <BottomNav />}
    </AuthContext.Provider>
  );
}
