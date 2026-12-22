import { Fragment, useMemo, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  Bot,
  Boxes,
  Check,
  ChevronsUpDown,
  FileText,
  Home,
  Image as ImageIcon,
  Inbox,
  KeyRound,
  LayoutTemplate,
  LogOut,
  Monitor,
  Moon,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Radar,
  Settings,
  Shield,
  Sun,
  SunMoon,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { authApi, sitesApi } from "@/api/endpoints";
import type { Site } from "@/api/types";
import { CommandPalette } from "@/components/CommandPalette";
import { CreateSiteDialog } from "@/components/layout/CreateSiteDialog";
import { ShellProvider, useShellState } from "@/components/layout/shell-context";
import { SiteMark } from "@/components/layout/SiteMark";
import { useStepUpMfa } from "@/components/StepUpMfaDialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { useTheme, type ThemePreference } from "@/contexts/ThemeContext";
import { CAPABILITIES, ROLE_META, isUnrestrictedAccount } from "@/lib/rbac";
import { cn, getInitials } from "@/lib/utils";
import { errorMessage, isCancelled } from "@/lib/errors";

interface Crumb {
  label: string;
  to?: string;
  onClick?: () => void;
}

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
const MOD_KEY = IS_MAC ? "⌘" : "Ctrl";

function NavLinkItem({
  to,
  icon: Icon,
  label,
  isActive,
}: {
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  isActive: boolean;
}) {
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={isActive} tooltip={label}>
        <Link to={to} onClick={() => setOpenMobile(false)} aria-current={isActive ? "page" : undefined}>
          <Icon />
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function AppShellInner() {
  const { user, can, logout, logoutAll, refetchMe } = useAuth();
  const { sites, site, siteSlug, maxSites, setSiteSlug, schema, refetchSites } = useSite();
  const { theme, preference, setPreference, toggleTheme } = useTheme();
  const { withStepUp } = useStepUpMfa();
  const queryClient = useQueryClient();
  const { isMobile, state, setOpenMobile } = useSidebar();
  const isCollapsedIconRail = !isMobile && state === "collapsed";
  const navigate = useNavigate();
  const location = useLocation();
  const [commandOpen, setCommandOpen] = useState(false);
  const [createSiteOpen, setCreateSiteOpen] = useState(false);
  const [pausePopoverOpen, setPausePopoverOpen] = useState(false);
  const [passwordBannerDismissed, setPasswordBannerDismissed] = useState(false);
  const shell = useShellState();

  const dismissPasswordBannerMutation = useMutation({
    mutationFn: () => authApi.dismissPasswordPrompt(),
    onMutate: () => {
      setPasswordBannerDismissed(true);
    },
    onSuccess: async () => {
      await refetchMe();
    },
    onError: () => {
      setPasswordBannerDismissed(false);
    },
  });

  const showPasswordChangeBanner =
    Boolean(user?.passwordChangeRecommended) &&
    !passwordBannerDismissed &&
    !shell.fullBleed &&
    location.pathname !== "/account";

  const resumeWritesMutation = useMutation({
    mutationFn: () => withStepUp(() => sitesApi.resumeAgentWrites(siteSlug)),
    onSuccess: async () => {
      await refetchSites();
      setPausePopoverOpen(false);
      toast.success("AI agent writes resumed");
    },
    onError: (err) => {
      if (isCancelled(err)) return;
      toast.error(errorMessage(err, "Failed to resume agent writes"));
    },
  });

  const postTypes = schema?.postTypes ?? [];
  const collections = postTypes.filter((pt) => pt.kind !== "singleton");
  const singletons = postTypes.filter((pt) => pt.kind === "singleton");

  const canReadMedia = can(CAPABILITIES.MEDIA_READ);
  const canReadForms = can(CAPABILITIES.FORM_READ) && isUnrestrictedAccount(user);
  const canManageSchema = can(CAPABILITIES.SCHEMA_MANAGE);
  const canManageKeys = can(CAPABILITIES.API_KEY_MANAGE);
  const canManageUsers = can(CAPABILITIES.USER_MANAGE);
  const canViewOps = can(CAPABILITIES.SITE_MANAGE) || can(CAPABILITIES.AUDIT_READ);
  const canViewSettings = can(CAPABILITIES.SITE_MANAGE) || can(CAPABILITIES.ORG_MANAGE);
  const canManageSites = can(CAPABILITIES.SITE_MANAGE);
  const siteLimitReached = maxSites > 0 && sites.length >= maxSites;
  const canManageVisibility = can(CAPABILITIES.SITE_MANAGE);
  const hasManageSection =
    canManageSchema || canManageKeys || canManageUsers || canViewOps || canViewSettings;

  const pathname = location.pathname;

  const breadcrumbs = useMemo<Crumb[]>(() => {
    if (pathname === "/" || pathname === "") {
      return [{ label: "Home" }];
    }
    if (pathname === "/media") return [{ label: "Media" }];
    if (pathname === "/forms") return [{ label: "Forms" }];
    if (pathname.startsWith("/forms/")) {
      const formSlug = decodeURIComponent(pathname.split("/")[2] || "");
      return [{ label: "Forms", to: "/forms" }, { label: formSlug || "Submissions" }];
    }
    if (pathname === "/schema") return [{ label: "Content Models" }];
    if (pathname === "/agents") return [{ label: "AI Agents" }];
    if (pathname === "/api-keys") return [{ label: "API Keys" }];
    if (pathname === "/team") return [{ label: "Team" }];
    if (pathname === "/operations") return [{ label: "Webhooks & Logs" }];
    if (pathname === "/visibility") return [{ label: "Visibility" }];
    if (pathname === "/settings") return [{ label: "Site Settings" }];
    if (pathname === "/account") return [{ label: "Account & Security" }];

    if (pathname.startsWith("/content/")) {
      const segments = pathname.split("/").filter(Boolean);
      const slug = decodeURIComponent(segments[1] || "");
      const pt = postTypes.find((item) => item.slug === slug);
      const ptLabel = pt
        ? pt.kind === "singleton"
          ? pt.singularName || pt.slug
          : pt.pluralName || pt.slug
        : slug || "Content";

      if (segments.length === 2) {
        return [{ label: "Content" }, { label: ptLabel }];
      }
      const actionSeg = segments[2];
      return [
        { label: "Content" },
        { label: ptLabel, to: `/content/${encodeURIComponent(slug)}` },
        { label: actionSeg === "new" ? `New ${pt?.singularName || "Entry"}` : "Edit Entry" },
      ];
    }

    return [{ label: "Home" }];
  }, [pathname, postTypes]);

  const visibleCrumbs = useMemo<Crumb[]>(() => {
    if (shell.crumbs && shell.crumbs.length > 0) return shell.crumbs;
    if (!shell.crumbTitle || breadcrumbs.length === 0) return breadcrumbs;
    const next = [...breadcrumbs];
    next[next.length - 1] = { label: shell.crumbTitle };
    return next;
  }, [breadcrumbs, shell.crumbTitle, shell.crumbs]);

  const parentCrumb = visibleCrumbs.length > 1 ? visibleCrumbs[visibleCrumbs.length - 2] : undefined;

  const roleLabel = user?.role ? ROLE_META[user.role]?.label ?? user.role : "";
  const avatarUrl = user?.avatarAssetId
    ? `/delivery/v1/media/${encodeURIComponent(user.avatarAssetId)}`
    : undefined;

  const handleSignOut = async () => {
    await logout();
    navigate("/auth", { replace: true });
  };

  const handleSignOutAll = async () => {
    await logoutAll();
    toast.success("Signed out of all devices");
    navigate("/auth", { replace: true });
  };

  const handleSelectSite = (targetSite: Site) => {
    setOpenMobile(false);
    if (targetSite.slug === siteSlug) return;
    setSiteSlug(targetSite.slug);
    void queryClient.invalidateQueries({
      predicate: (query) => {
        const root = String(query.queryKey[0] ?? "");
        return ![
          "auth",
          "sites",
          "healthz",
          "organization",
          "system-runtime",
          "users",
          "invitations",
          "webauthn-credentials",
        ].includes(root);
      },
    });
    if (pathname.startsWith("/content/")) {
      navigate("/");
    } else if (pathname.startsWith("/forms/")) {
      navigate("/forms");
    }
    toast.success(`Switched to ${targetSite.name}`);
  };

  const openCommand = () => {
    setOpenMobile(false);
    setCommandOpen(true);
  };

  return (
    <ShellProvider value={shell.value}>
      <Sidebar variant="inset" collapsible="icon">
        {/* Header: site switcher + search */}
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    className="h-10 gap-2.5 px-2 group-data-[collapsible=icon]:!p-1.5"
                    tooltip={site?.name || "Switch site"}
                    aria-label={`Current site: ${site?.name || "Workspace"}. Switch site`}
                  >
                    <SiteMark name={site?.name} baseUrl={site?.baseUrl} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-sidebar-accent-foreground">
                      {site?.name || "Workspace"}
                    </span>
                    <ChevronsUpDown className="ml-auto !size-4 shrink-0 !text-faint" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  className="w-[--radix-dropdown-menu-trigger-width] min-w-72"
                  side={isCollapsedIconRail ? "right" : "bottom"}
                  align="start"
                  sideOffset={6}
                >
                  <DropdownMenuLabel className="flex items-center justify-between">
                    <span>Sites</span>
                    <span className="tabular-nums text-faint">
                      {maxSites > 0 ? `${sites.length} / ${maxSites}` : sites.length}
                    </span>
                  </DropdownMenuLabel>
                  {sites.map((s) => {
                    const active = s.slug === siteSlug;
                    return (
                      <DropdownMenuItem
                        key={s.id}
                        onSelect={() => handleSelectSite(s)}
                        className="h-auto py-1.5"
                      >
                        <SiteMark name={s.name} baseUrl={s.baseUrl} className={cn(!active && "bg-muted text-muted-foreground shadow-none")} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">{s.name}</p>
                          <p className="truncate font-mono text-2xs text-faint">{s.slug}</p>
                        </div>
                        {active && <Check className="!text-foreground" />}
                      </DropdownMenuItem>
                    );
                  })}
                  {(canManageSites || canViewSettings) && (
                    <>
                      <DropdownMenuSeparator />
                      {canManageSites && (
                        <DropdownMenuItem
                          disabled={siteLimitReached}
                          onSelect={() => {
                            setOpenMobile(false);
                            setCreateSiteOpen(true);
                          }}
                        >
                          <Plus />
                          <span>{siteLimitReached ? `Site limit reached (${maxSites})` : "New site"}</span>
                        </DropdownMenuItem>
                      )}
                      {canViewSettings && (
                        <DropdownMenuItem onSelect={() => navigate("/settings")}>
                          <Settings />
                          Site settings
                        </DropdownMenuItem>
                      )}
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={openCommand}
                tooltip={`Search (${MOD_KEY}K)`}
                className="mt-1 text-muted-foreground"
              >
                <Search />
                <span className="flex-1">Search</span>
                <Kbd className="ml-auto bg-sidebar group-data-[collapsible=icon]:hidden">{MOD_KEY}K</Kbd>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <NavLinkItem to="/" icon={Home} label="Home" isActive={pathname === "/"} />
                {canReadMedia && (
                  <NavLinkItem to="/media" icon={ImageIcon} label="Media" isActive={pathname === "/media"} />
                )}
                {canReadForms && (
                  <NavLinkItem
                    to="/forms"
                    icon={Inbox}
                    label="Forms"
                    isActive={pathname === "/forms" || pathname.startsWith("/forms/")}
                  />
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup>
            <SidebarGroupLabel>Content</SidebarGroupLabel>
            {canManageSchema && (
              <SidebarGroupAction asChild title="New content model">
                <Link to="/schema" aria-label="New content model" onClick={() => setOpenMobile(false)}>
                  <Plus />
                </Link>
              </SidebarGroupAction>
            )}
            <SidebarGroupContent>
              {collections.length === 0 && singletons.length === 0 ? (
                <div className="mx-2 rounded-md border border-dashed border-sidebar-border px-2.5 py-2 text-xs leading-relaxed text-muted-foreground group-data-[collapsible=icon]:hidden">
                  {canManageSchema ? (
                    <span>
                      No models yet.{" "}
                      <Link
                        to="/schema"
                        onClick={() => setOpenMobile(false)}
                        className="font-medium text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground"
                      >
                        Set up content
                      </Link>
                    </span>
                  ) : (
                    <span>No content models available yet.</span>
                  )}
                </div>
              ) : (
                <SidebarMenu>
                  {collections.map((pt) => {
                    const target = `/content/${encodeURIComponent(pt.slug)}`;
                    return (
                      <NavLinkItem
                        key={pt.slug}
                        to={target}
                        icon={FileText}
                        label={pt.pluralName || pt.slug}
                        isActive={pathname === target || pathname.startsWith(`${target}/`)}
                      />
                    );
                  })}
                  {singletons.map((pt) => {
                    const target = `/content/${encodeURIComponent(pt.slug)}`;
                    return (
                      <NavLinkItem
                        key={pt.slug}
                        to={target}
                        icon={LayoutTemplate}
                        label={pt.singularName || pt.slug}
                        isActive={pathname === target || pathname.startsWith(`${target}/`)}
                      />
                    );
                  })}
                </SidebarMenu>
              )}
            </SidebarGroupContent>
          </SidebarGroup>

          {/* Manage group — strictly role-gated (hidden from writers/editors/viewers) */}
          {hasManageSection && (
            <SidebarGroup>
              <SidebarGroupLabel>Manage</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {canManageSchema && (
                    <NavLinkItem to="/schema" icon={Boxes} label="Content Models" isActive={pathname === "/schema"} />
                  )}
                  {canManageKeys && (
                    <>
                      <NavLinkItem to="/agents" icon={Bot} label="AI Agents" isActive={pathname === "/agents"} />
                      <NavLinkItem to="/api-keys" icon={KeyRound} label="API Keys" isActive={pathname === "/api-keys"} />
                    </>
                  )}
                  {canManageUsers && (
                    <NavLinkItem to="/team" icon={Users} label="Team" isActive={pathname === "/team"} />
                  )}
                  {canViewOps && (
                    <NavLinkItem
                      to="/operations"
                      icon={Activity}
                      label="Webhooks & Logs"
                      isActive={pathname === "/operations"}
                    />
                  )}
                  {canManageVisibility && (
                    <NavLinkItem to="/visibility" icon={Radar} label="Visibility" isActive={pathname === "/visibility"} />
                  )}
                  {canViewSettings && (
                    <NavLinkItem to="/settings" icon={Settings} label="Site Settings" isActive={pathname === "/settings"} />
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}
        </SidebarContent>

        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    size="lg"
                    className="h-11 group-data-[collapsible=icon]:!p-1"
                    tooltip={user?.displayName || user?.email || "Account"}
                  >
                    <Avatar className="h-7 w-7">
                      {avatarUrl && <AvatarImage src={avatarUrl} alt={user?.displayName || "User avatar"} />}
                      <AvatarFallback className="bg-sidebar-accent text-2xs text-sidebar-accent-foreground">
                        {getInitials(user?.displayName, user?.email)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="grid min-w-0 flex-1 text-left leading-tight">
                      <span className="truncate text-sm font-medium text-sidebar-accent-foreground">
                        {user?.displayName || user?.email}
                      </span>
                      <span className="truncate text-2xs text-muted-foreground">{roleLabel}</span>
                    </div>
                    <ChevronsUpDown className="ml-auto !size-4 !text-faint" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  className="w-[--radix-dropdown-menu-trigger-width] min-w-64"
                  side={isCollapsedIconRail ? "right" : "top"}
                  align={isCollapsedIconRail ? "end" : "start"}
                  sideOffset={6}
                >
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex items-center gap-2.5 py-0.5">
                      <Avatar className="h-9 w-9">
                        {avatarUrl && <AvatarImage src={avatarUrl} alt={user?.displayName || "User avatar"} />}
                        <AvatarFallback>{getInitials(user?.displayName, user?.email)}</AvatarFallback>
                      </Avatar>
                      <div className="grid min-w-0 flex-1 text-left leading-tight">
                        <span className="truncate text-sm font-medium text-foreground">{user?.displayName}</span>
                        <span className="truncate text-xs text-muted-foreground">{user?.email}</span>
                      </div>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => navigate("/account")}>
                    <Shield />
                    Account &amp; Security
                  </DropdownMenuItem>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <SunMoon />
                      Theme
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="min-w-36">
                      <DropdownMenuRadioGroup
                        value={preference}
                        onValueChange={(v) => setPreference(v as ThemePreference)}
                      >
                        <DropdownMenuRadioItem value="light">
                          <Sun /> Light
                        </DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="dark">
                          <Moon /> Dark
                        </DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="system">
                          <Monitor /> System
                        </DropdownMenuRadioItem>
                      </DropdownMenuRadioGroup>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuItem onSelect={openCommand}>
                    <Search />
                    Command menu
                    <DropdownMenuShortcut>{MOD_KEY}K</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={handleSignOut}>
                    <LogOut />
                    Sign out
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={handleSignOutAll}>
                    <LogOut />
                    Sign out all devices
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <header className="z-20 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-3 sm:px-4">
          <SidebarTrigger />
          <Separator orientation="vertical" className="h-4" />
          {parentCrumb?.onClick ? (
            <Button
              variant="ghost-muted"
              size="icon-sm"
              className="sm:hidden"
              aria-label={`Back to ${parentCrumb.label}`}
              onClick={parentCrumb.onClick}
            >
              <ArrowLeft />
            </Button>
          ) : parentCrumb?.to ? (
            <Button asChild variant="ghost-muted" size="icon-sm" className="sm:hidden">
              <Link to={parentCrumb.to} aria-label={`Back to ${parentCrumb.label}`}>
                <ArrowLeft />
              </Link>
            </Button>
          ) : null}
          <Breadcrumb className="min-w-0 flex-1 pl-1">
            <BreadcrumbList className="flex-nowrap">
              {visibleCrumbs.map((crumb, idx) => {
                const isLast = idx === visibleCrumbs.length - 1;
                return (
                  <Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 && <BreadcrumbSeparator className="hidden sm:inline-flex" />}
                    <BreadcrumbItem className={cn(!isLast && "hidden shrink-0 sm:inline-flex", isLast && "min-w-0")}>
                      {isLast ? (
                        <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                      ) : crumb.onClick ? (
                        <BreadcrumbLink asChild>
                          <button type="button" onClick={crumb.onClick}>
                            {crumb.label}
                          </button>
                        </BreadcrumbLink>
                      ) : crumb.to ? (
                        <BreadcrumbLink asChild>
                          <Link to={crumb.to}>{crumb.label}</Link>
                        </BreadcrumbLink>
                      ) : (
                        <span className="truncate">{crumb.label}</span>
                      )}
                    </BreadcrumbItem>
                  </Fragment>
                );
              })}
            </BreadcrumbList>
          </Breadcrumb>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Page-provided actions (e.g. entry editor status + publish) */}
            <div ref={shell.setActionsTarget} className="flex items-center gap-1.5 empty:hidden" />

            {site?.agentWritesPaused && (
              <Popover open={pausePopoverOpen} onOpenChange={setPausePopoverOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-warning/30 bg-warning/10 px-3 text-xs font-medium text-warning transition-colors hover:bg-warning/15"
                  >
                    <PauseCircle className="h-4 w-4" />
                    <span className="hidden sm:inline">Agents Paused</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 space-y-3">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-foreground">AI agent writes are paused</p>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      API keys and MCP tools can read content, but cannot create or update entries until
                      resumed. Your team can keep editing normally.
                    </p>
                  </div>
                  {can(CAPABILITIES.SITE_MANAGE) && (
                    <Button
                      size="sm"
                      className="w-full"
                      loading={resumeWritesMutation.isPending}
                      onClick={() => resumeWritesMutation.mutate()}
                    >
                      {!resumeWritesMutation.isPending && <PlayCircle />}
                      {resumeWritesMutation.isPending ? "Resuming…" : "Resume AI Agent Writes"}
                    </Button>
                  )}
                </PopoverContent>
              </Popover>
            )}

            <SimpleTooltip content="Search" shortcut={`${MOD_KEY}K`} side="bottom">
              <Button
                variant="ghost-muted"
                size="icon-sm"
                // Phones: the editor needs the room for its own actions; search stays in the sidebar.
                className={cn("md:hidden", shell.fullBleed && "hidden")}
                onClick={openCommand}
                aria-label="Open command menu"
              >
                <Search />
              </Button>
            </SimpleTooltip>

            {!shell.fullBleed && (
              <SimpleTooltip content={theme === "dark" ? "Light mode" : "Dark mode"} side="bottom">
                <Button
                  variant="ghost-muted"
                  size="icon-sm"
                  onClick={toggleTheme}
                  aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                >
                  {theme === "dark" ? <Sun /> : <Moon />}
                </Button>
              </SimpleTooltip>
            )}
          </div>
        </header>

        <div data-shell-scroll className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <main
            className={cn(
              shell.fullBleed
                ? "flex h-full min-h-0 flex-col"
                : "mx-auto w-full max-w-[1280px] px-4 pb-16 pt-6 sm:px-6 lg:px-10 lg:pt-10",
            )}
          >
            {showPasswordChangeBanner && (
              <div
                role="status"
                className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <KeyRound className="h-4 w-4 shrink-0 text-brand" />
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">Using your generated initial password?</span>{" "}
                    You can switch to a password you&apos;ll remember anytime in Account &amp; Security.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => navigate("/account?tab=password")}
                  >
                    Change password
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost-muted"
                    aria-label="Dismiss password reminder"
                    disabled={dismissPasswordBannerMutation.isPending}
                    onClick={() => dismissPasswordBannerMutation.mutate()}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
            <Outlet />
          </main>
        </div>

        {/* Floating layer pinned to the bottom of the main panel (bulk action bars). */}
        <div
          ref={shell.setFloatingTarget}
          className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex justify-center px-4 empty:hidden [&>*]:pointer-events-auto"
        />
      </SidebarInset>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
      <CreateSiteDialog
        open={createSiteOpen}
        onOpenChange={setCreateSiteOpen}
        onCreated={(createdSite) => {
          void refetchSites().then(() => {
            handleSelectSite(createdSite);
          });
        }}
      />
    </ShellProvider>
  );
}

export function AppShell() {
  return (
    <SidebarProvider>
      <AppShellInner />
    </SidebarProvider>
  );
}
