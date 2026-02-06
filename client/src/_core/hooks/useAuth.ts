import { trpc } from "@/lib/trpc";
import { TRPCClientError } from "@trpc/client";
import { useCallback, useEffect, useMemo, useState } from "react";

type UseAuthOptions = {
  redirectOnUnauthenticated?: boolean;
  redirectPath?: string;
};

export function useAuth(options?: UseAuthOptions) {
  const { redirectOnUnauthenticated = false, redirectPath = "/login" } =
    options ?? {};
  const utils = trpc.useUtils();
  const [hasCheckedAuth, setHasCheckedAuth] = useState(false);

  // Check standalone password-based auth session
  const standaloneQuery = trpc.auth.meStandalone.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 5 * 60 * 1000, // 5 minutes - JWT session rarely changes mid-use
  });

  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      utils.auth.meStandalone.setData(undefined, null);
    },
  });

  const logout = useCallback(async () => {
    try {
      await logoutMutation.mutateAsync();
    } catch (error: unknown) {
      if (
        error instanceof TRPCClientError &&
        error.data?.code === "UNAUTHORIZED"
      ) {
        return;
      }
      throw error;
    } finally {
      utils.auth.meStandalone.setData(undefined, null);
      await utils.auth.meStandalone.invalidate();
      // Redirect to login page after logout
      window.location.href = "/login";
    }
  }, [logoutMutation, utils]);

  // Determine if we're still loading
  const isLoading = standaloneQuery.isLoading || logoutMutation.isPending;

  // Mark auth as checked once standalone query has completed
  useEffect(() => {
    if (standaloneQuery.isFetched) {
      setHasCheckedAuth(true);
    }
  }, [standaloneQuery.isFetched]);

  const state = useMemo(() => {
    // User is authenticated if they have a valid standalone session
    const user = standaloneQuery.data || null;

    localStorage.setItem(
      "manus-runtime-user-info",
      JSON.stringify(user)
    );
    return {
      user,
      loading: isLoading || !hasCheckedAuth,
      error: standaloneQuery.error ?? logoutMutation.error ?? null,
      isAuthenticated: Boolean(user),
    };
  }, [
    standaloneQuery.data,
    standaloneQuery.error,
    logoutMutation.error,
    isLoading,
    hasCheckedAuth,
  ]);

  useEffect(() => {
    if (!redirectOnUnauthenticated) return;
    if (!hasCheckedAuth) return; // Wait until auth check is complete
    if (state.loading) return;
    if (state.user) return;
    if (typeof window === "undefined") return;
    
    // Don't redirect if already on auth pages
    const authPages = ['/login', '/register', '/forgot-password', '/reset-password'];
    const currentPath = window.location.pathname;
    if (authPages.some(page => currentPath.startsWith(page))) return;
    
    // Don't redirect if on public form routes
    if (currentPath.startsWith('/forms/') && currentPath.split('/').length === 3) return;

    window.location.href = redirectPath;
  }, [
    redirectOnUnauthenticated,
    redirectPath,
    state.loading,
    state.user,
    hasCheckedAuth,
  ]);

  return {
    ...state,
    refresh: () => {
      standaloneQuery.refetch();
    },
    logout,
  };
}
