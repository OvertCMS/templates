import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { schemaApi, sitesApi } from "@/api/endpoints";
import type { SchemaContract, Site } from "@/api/types";
import { useAuth } from "./AuthContext";

interface SiteContextValue {
  sites: Site[];
  site: Site | null;
  siteSlug: string;
  defaultSiteSlug: string;
  maxSites: number;
  setSiteSlug: (slug: string) => void;
  schema: SchemaContract | null;
  isLoadingSites: boolean;
  isLoadingSchema: boolean;
  refetchSites: () => Promise<void>;
  refetchSchema: () => Promise<void>;
}

const SITE_STORAGE_KEY = "overtcms-active-site";

const SiteContext = createContext<SiteContextValue | null>(null);

function readInitialSiteSlug(): string {
  if (typeof window === "undefined") return "default";
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get("site")?.trim();
  if (fromQuery) {
    window.localStorage.setItem(SITE_STORAGE_KEY, fromQuery);
    params.delete("site");
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);
    return fromQuery;
  }
  return window.localStorage.getItem(SITE_STORAGE_KEY) || "default";
}

export function SiteProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [selectedSlug, setSelectedSlugState] = useState<string>(readInitialSiteSlug);

  const sitesQuery = useQuery({
    queryKey: ["sites"],
    queryFn: () => sitesApi.list(),
    enabled: isAuthenticated,
    staleTime: 30_000,
  });

  const sites = sitesQuery.data?.sites ?? [];
  const defaultSiteSlug = sitesQuery.data?.defaultSiteSlug;
  const maxSites = sitesQuery.data?.maxSites ?? 0;

  const activeSite = useMemo(() => {
    if (sites.length === 0) return null;
    return (
      sites.find((s) => s.slug === selectedSlug) ??
      (defaultSiteSlug ? sites.find((s) => s.slug === defaultSiteSlug) : undefined) ??
      sites[0] ??
      null
    );
  }, [sites, selectedSlug, defaultSiteSlug]);

  const effectiveSlug = activeSite?.slug ?? defaultSiteSlug ?? selectedSlug;

  // Heal stale localStorage site slug if the active server site slug changed.
  useEffect(() => {
    if (!activeSite || activeSite.slug === selectedSlug) return;
    setSelectedSlugState(activeSite.slug);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SITE_STORAGE_KEY, activeSite.slug);
    }
  }, [activeSite, selectedSlug]);

  const schemaQuery = useQuery({
    queryKey: ["site-schema", effectiveSlug],
    queryFn: () => schemaApi.getSiteSchema(effectiveSlug),
    enabled: isAuthenticated && Boolean(effectiveSlug),
    staleTime: 30_000,
  });

  const setSiteSlug = (slug: string) => {
    setSelectedSlugState(slug);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SITE_STORAGE_KEY, slug);
    }
  };

  const refetchSites = async () => {
    await queryClient.invalidateQueries({ queryKey: ["sites"] });
  };

  const refetchSchema = async () => {
    await queryClient.invalidateQueries({ queryKey: ["site-schema", effectiveSlug] });
  };

  return (
    <SiteContext.Provider
      value={{
        sites,
        site: activeSite,
        siteSlug: effectiveSlug,
        defaultSiteSlug: defaultSiteSlug || "default",
        maxSites,
        setSiteSlug,
        schema: schemaQuery.data ?? null,
        isLoadingSites: sitesQuery.isLoading,
        isLoadingSchema: schemaQuery.isLoading,
        refetchSites,
        refetchSchema,
      }}
    >
      {children}
    </SiteContext.Provider>
  );
}

export function useSite(): SiteContextValue {
  const ctx = useContext(SiteContext);
  if (!ctx) {
    throw new Error("useSite must be used within SiteProvider");
  }
  return ctx;
}
