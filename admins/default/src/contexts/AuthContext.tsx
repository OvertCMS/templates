import { createContext, useCallback, useContext, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authApi } from "@/api/endpoints";
import { ApiError } from "@/api/client";
import type { ManagedRuntimeInfo, User, UserSession } from "@/api/types";
import { hasCap, type Capability } from "@/lib/rbac";

interface AuthContextValue {
  user: User | null;
  session: UserSession | null;
  hasMfaEnabled: boolean;
  mfaVerifiedAt: string | null;
  managed: ManagedRuntimeInfo | null;
  isManagedMode: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  can: (cap: Capability) => boolean;
  refetchMe: () => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      try {
        return await authApi.me();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          return { user: null };
        }
        throw err;
      }
    },
    retry: false,
    staleTime: 30_000,
  });

  const user = meQuery.data?.user ?? null;
  const session = meQuery.data?.session ?? null;
  const hasMfaEnabled = Boolean(meQuery.data?.hasMfaEnabled);
  const mfaVerifiedAt = meQuery.data?.mfaVerifiedAt ?? null;
  const managed = meQuery.data?.managed ?? null;
  const isManagedMode = Boolean(managed?.enabled);

  const can = useCallback((cap: Capability) => hasCap(user?.role, cap), [user?.role]);

  const refetchMe = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    await meQuery.refetch();
  }, [queryClient, meQuery]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local auth state even if the session was already expired or revoked.
    } finally {
      await queryClient.cancelQueries();
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
      queryClient.setQueryData(["auth", "me"], { user: null });
    }
  }, [queryClient]);

  const logoutAll = useCallback(async () => {
    try {
      await authApi.logoutAll();
    } catch {
      // Clear local auth state even if the session was already expired or revoked.
    } finally {
      await queryClient.cancelQueries();
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
      queryClient.setQueryData(["auth", "me"], { user: null });
    }
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        hasMfaEnabled,
        mfaVerifiedAt,
        managed,
        isManagedMode,
        isAuthenticated: Boolean(user),
        isLoading: meQuery.isLoading,
        can,
        refetchMe,
        logout,
        logoutAll,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
