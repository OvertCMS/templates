import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Bot,
  Boxes,
  CornerDownLeft,
  FilePlus2,
  FileText,
  Home,
  Image as ImageIcon,
  Inbox,
  KeyRound,
  LayoutTemplate,
  Monitor,
  Moon,
  Radar,
  Settings,
  Shield,
  Sun,
  Users,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { Kbd } from "@/components/ui/kbd";
import { useTheme } from "@/contexts/ThemeContext";
import { CAPABILITIES, isUnrestrictedAccount } from "@/lib/rbac";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { can, user } = useAuth();
  const { schema } = useSite();
  const { preference, setPreference } = useTheme();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const go = (to: string) => {
    onOpenChange(false);
    navigate(to);
  };

  const collections = (schema?.postTypes ?? []).filter((pt) => pt.kind !== "singleton");
  const singletons = (schema?.postTypes ?? []).filter((pt) => pt.kind === "singleton");

  const canCreateEntries = can(CAPABILITIES.ENTRY_CREATE);
  const canReadMedia = can(CAPABILITIES.MEDIA_READ);
  const canReadForms = can(CAPABILITIES.FORM_READ) && isUnrestrictedAccount(user);
  const canManageSchema = can(CAPABILITIES.SCHEMA_MANAGE);
  const canManageKeys = can(CAPABILITIES.API_KEY_MANAGE);
  const canManageUsers = can(CAPABILITIES.USER_MANAGE);
  const canViewOps = can(CAPABILITIES.SITE_MANAGE) || can(CAPABILITIES.AUDIT_READ);
  const canViewSettings = can(CAPABILITIES.SITE_MANAGE) || can(CAPABILITIES.ORG_MANAGE);
  const canManageVisibility = can(CAPABILITIES.SITE_MANAGE);
  const hasManageLinks =
    canManageSchema || canManageKeys || canManageUsers || canViewOps || canViewSettings;

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search & Jump"
      description="Quickly jump to content collections, settings, or actions."
      footer={
        <>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            Navigate
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>
              <CornerDownLeft className="h-2.5 w-2.5" />
            </Kbd>
            Open
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5">
            <Kbd>esc</Kbd>
            Close
          </span>
        </>
      }
    >
      <CommandInput placeholder="Jump to content, pages, or actions…" />
      <CommandList>
        <CommandEmpty>No matching pages or actions found.</CommandEmpty>

        <CommandGroup heading="Workspace">
          <CommandItem value="home dashboard overview" onSelect={() => go("/")}>
            <Home />
            <span>Home</span>
          </CommandItem>
          {canReadMedia && (
            <CommandItem value="media library images files assets" onSelect={() => go("/media")}>
              <ImageIcon />
              <span>Media</span>
            </CommandItem>
          )}
          {canReadForms && (
            <CommandItem value="forms submissions inbox contact responses leads" onSelect={() => go("/forms")}>
              <Inbox />
              <span>Forms</span>
            </CommandItem>
          )}
        </CommandGroup>

        {(collections.length > 0 || singletons.length > 0) && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Content">
              {collections.map((pt) => (
                <CommandItem
                  key={`nav-${pt.slug}`}
                  value={`content ${pt.pluralName} ${pt.singularName} ${pt.slug}`}
                  onSelect={() => go(`/content/${encodeURIComponent(pt.slug)}`)}
                >
                  <FileText />
                  <span>{pt.pluralName || pt.slug}</span>
                </CommandItem>
              ))}
              {singletons.map((pt) => (
                <CommandItem
                  key={`nav-${pt.slug}`}
                  value={`singleton ${pt.singularName} ${pt.slug}`}
                  onSelect={() => go(`/content/${encodeURIComponent(pt.slug)}`)}
                >
                  <LayoutTemplate />
                  <span>{pt.singularName || pt.slug}</span>
                  <CommandShortcut>Page</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {canCreateEntries && collections.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Quick Create">
              {collections.map((pt) => (
                <CommandItem
                  key={`create-${pt.slug}`}
                  value={`new create write ${pt.singularName} ${pt.pluralName} ${pt.slug}`}
                  onSelect={() => go(`/content/${encodeURIComponent(pt.slug)}/new`)}
                >
                  <FilePlus2 />
                  <span>New {pt.singularName || pt.slug}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {hasManageLinks && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Manage">
              {canManageSchema && (
                <CommandItem value="content models schema studio fields components" onSelect={() => go("/schema")}>
                  <Boxes />
                  <span>Content Models</span>
                </CommandItem>
              )}
              {canManageKeys && (
                <>
                  <CommandItem value="ai agents mcp claude cursor automation" onSelect={() => go("/agents")}>
                    <Bot />
                    <span>AI Agents</span>
                  </CommandItem>
                  <CommandItem value="api keys delivery frontend tokens integrations" onSelect={() => go("/api-keys")}>
                    <KeyRound />
                    <span>API Keys</span>
                  </CommandItem>
                </>
              )}
              {canManageUsers && (
                <CommandItem value="team members roles invitations users" onSelect={() => go("/team")}>
                  <Users />
                  <span>Team</span>
                </CommandItem>
              )}
              {canViewOps && (
                <CommandItem value="webhooks logs redirects audit operations" onSelect={() => go("/operations")}>
                  <Activity />
                  <span>Webhooks &amp; Logs</span>
                </CommandItem>
              )}
              {canManageVisibility && (
                <CommandItem value="visibility seo aeo robots sitemap rss llms crawlers" onSelect={() => go("/visibility")}>
                  <Radar />
                  <span>Visibility</span>
                </CommandItem>
              )}
              {canViewSettings && (
                <CommandItem value="site settings languages organization brief" onSelect={() => go("/settings")}>
                  <Settings />
                  <span>Site Settings</span>
                </CommandItem>
              )}
            </CommandGroup>
          </>
        )}

        <CommandSeparator />
        <CommandGroup heading="Account & Preferences">
          <CommandItem value="account security profile 2fa mfa passkeys" onSelect={() => go("/account")}>
            <Shield />
            <span>Account &amp; Security</span>
          </CommandItem>
          {(
            [
              { value: "light", label: "Light", icon: Sun },
              { value: "dark", label: "Dark", icon: Moon },
              { value: "system", label: "System", icon: Monitor },
            ] as const
          ).map((opt) => (
            <CommandItem
              key={opt.value}
              value={`theme appearance ${opt.value} mode`}
              onSelect={() => {
                setPreference(opt.value);
                onOpenChange(false);
              }}
            >
              <opt.icon />
              <span>{opt.label} theme</span>
              {preference === opt.value && <CommandShortcut>Active</CommandShortcut>}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
