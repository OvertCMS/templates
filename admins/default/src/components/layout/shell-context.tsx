import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

/**
 * Shell slots let a page shape the app chrome without owning it:
 *
 *  - `useShellLayout({ fullBleed: true })`  — page manages its own width/padding and
 *    scrolling (the entry editor). Default pages get the standard centred container.
 *  - `useShellLayout({ title: "Launch post" })` — replaces the last breadcrumb label.
 *  - `useShellLayout({ crumbs: [{ label: "Content Models", onClick }, { label: "Posts" }] })`
 *    — replaces the whole breadcrumb trail (for in-page sub-views).
 *  - `<TopbarActions>…</TopbarActions>`     — renders into the right side of the 48px
 *    top bar. Outside the shell (unit tests, isolated renders) it renders inline.
 *  - `<ShellFloating>…</ShellFloating>`     — bottom-centred floating layer anchored to the
 *    main panel (bulk action bars), so it centres on the content area, not the viewport.
 *
 * All hooks are no-ops when no shell is mounted.
 */
export interface ShellCrumb {
  label: string;
  /** Route to link to. */
  to?: string;
  /** Click handler (e.g. leave an in-page editor with an unsaved-changes guard). */
  onClick?: () => void;
}

interface ShellContextValue {
  setFullBleed: (value: boolean) => void;
  setCrumbTitle: (value: string | null) => void;
  setCrumbs: (value: ShellCrumb[] | null) => void;
  actionsTarget: HTMLElement | null;
  floatingTarget: HTMLElement | null;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellProvider({
  value,
  children,
}: {
  value: ShellContextValue;
  children: ReactNode;
}) {
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShellState() {
  const [fullBleed, setFullBleed] = useState(false);
  const [crumbTitle, setCrumbTitle] = useState<string | null>(null);
  const [crumbs, setCrumbs] = useState<ShellCrumb[] | null>(null);
  const [actionsTarget, setActionsTarget] = useState<HTMLElement | null>(null);
  const [floatingTarget, setFloatingTarget] = useState<HTMLElement | null>(null);
  const value = useMemo<ShellContextValue>(
    () => ({ setFullBleed, setCrumbTitle, setCrumbs, actionsTarget, floatingTarget }),
    [actionsTarget, floatingTarget],
  );
  return { fullBleed, crumbTitle, crumbs, setActionsTarget, setFloatingTarget, value };
}

export function useInShell(): boolean {
  return useContext(ShellContext) !== null;
}

export function useShellLayout({
  fullBleed,
  title,
  crumbs,
}: {
  fullBleed?: boolean;
  title?: string | null;
  crumbs?: ShellCrumb[] | null;
}) {
  const ctx = useContext(ShellContext);
  const setFullBleed = ctx?.setFullBleed;
  const setCrumbTitle = ctx?.setCrumbTitle;
  const setCrumbs = ctx?.setCrumbs;

  // Crumb handlers change identity every render; keep the latest in a ref and only push
  // new state when the visible trail (labels/links) actually changes.
  const crumbsRef = useRef(crumbs);
  crumbsRef.current = crumbs;
  const crumbsKey = crumbs === undefined ? undefined : JSON.stringify((crumbs ?? []).map((c) => [c.label, c.to ?? ""]));

  useLayoutEffect(() => {
    if (!setCrumbs || crumbsKey === undefined) return;
    const current = crumbsRef.current;
    setCrumbs(
      current && current.length > 0
        ? current.map((c, i) => ({
            label: c.label,
            to: c.to,
            onClick: c.onClick ? () => crumbsRef.current?.[i]?.onClick?.() : undefined,
          }))
        : null,
    );
    return () => setCrumbs(null);
  }, [setCrumbs, crumbsKey]);

  useLayoutEffect(() => {
    if (!setFullBleed || fullBleed === undefined) return;
    setFullBleed(fullBleed);
    return () => setFullBleed(false);
  }, [setFullBleed, fullBleed]);

  useLayoutEffect(() => {
    if (!setCrumbTitle || title === undefined) return;
    setCrumbTitle(title && title.trim() ? title : null);
    return () => setCrumbTitle(null);
  }, [setCrumbTitle, title]);
}

export function TopbarActions({ children }: { children: ReactNode }) {
  const ctx = useContext(ShellContext);
  if (ctx?.actionsTarget) {
    return createPortal(children, ctx.actionsTarget);
  }
  if (ctx) {
    // Shell is mounted but the slot hasn't attached yet (first paint) — render nothing.
    return null;
  }
  return <div className="flex flex-wrap items-center gap-1.5">{children}</div>;
}

/**
 * Bottom-centred floating surface (e.g. bulk action bars). Inside the shell it portals into
 * a layer pinned to the bottom of the main panel; outside it falls back to a viewport-fixed bar.
 */
export function ShellFloating({ children }: { children: ReactNode }) {
  const ctx = useContext(ShellContext);
  if (ctx?.floatingTarget) {
    return createPortal(children, ctx.floatingTarget);
  }
  if (ctx) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-30 flex justify-center px-4 [&>*]:pointer-events-auto">
      {children}
    </div>
  );
}
