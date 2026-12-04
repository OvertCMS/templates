# OvertCMS Admin — Design System v2

Calm, dense-where-useful developer & editorial tooling, in the spirit of Vercel,
Linear and Sanity Studio. Monochrome by default, one brand accent used sparingly,
hairline borders, deliberate surface hierarchy, and both themes treated as first-class.

Tokens live in [`src/index.css`](src/index.css) and [`tailwind.config.ts`](tailwind.config.ts).
Primitives live in [`src/components/ui`](src/components/ui); composed patterns in
[`src/components/patterns`](src/components/patterns).

---

## 1. Foundations

### Type — Geist / Geist Mono

| Class        | Size / line | Use                                                         |
| ------------ | ----------- | ----------------------------------------------------------- |
| `text-2xs`   | 12 / 16     | Kbd, tiny meta, counters                                    |
| `text-xs`    | 13 / 18     | Badges, helper text, table meta, timestamps                 |
| `text-sm`    | **14 / 22** | **Default UI** — nav, tables, menus, labels, buttons, inputs |
| `text-base`  | 15 / 24     | Body copy, card titles, emphasized UI                       |
| `text-md`    | 16 / 24     | Dialog titles, command input                                |
| `text-lg/xl` | 18 / 20     | Rare: section heroes                                        |
| `text-2xl`   | 26 / 34     | **Page titles** (`PageHeader`)                              |
| `text-3xl/4xl` | 32 / 40   | Document title in the editor, auth hero                     |

Editor prose (`src/styles/editor.css`): 18px document body (reading column 800px), 16px in compact field mode; headings are `em`-relative so they scale with it.

- Weights: 400 body, 500 labels/nav/buttons, 600 titles. Never 700+ in UI chrome.
- `font-mono` only for ids, slugs, keys, secrets, code, URLs/paths, hashes, versions, HTTP methods/status codes.
- Numbers in data views: `tabular-nums` (tables/kbd/time get it automatically).
- Do **not** use arbitrary pixel font sizes (`text-[11px]`, `text-[10px]`). Use `text-2xs` / `text-xs`.

### Colour tokens

| Role             | Tokens                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------- |
| Surfaces         | `bg-canvas` (chrome) → `bg-background` (page) → `bg-card` (raised) → `bg-popover` (floating) |
| Wells / fills    | `bg-muted` (+ `/40`, `/50` for quiet wells), `bg-accent` (hover)                        |
| Text             | `text-foreground` → `text-muted-foreground` → `text-faint` (meta / placeholders only)   |
| Lines            | `border-border` (hairlines) → `border-border-strong` (control outlines) → `border-input` |
| Accent           | `brand` — focus rings, links, selection, "info". **Not** for primary buttons.           |
| Status           | `success`, `warning`, `destructive`, `info` — each is a *readable text colour* per theme |

**Status recipe** (works in light & dark):

```tsx
<span className="border-success/25 bg-success/10 text-success">…</span>   // tint
<span className="bg-warning" />                                           // solid dot
```

**Banned:** raw palette classes (`emerald-*`, `amber-*`, `sky-*`, `rose-*`, `zinc-*`, `slate-*`, `red-*`, `green-*`, hex colours) and `dark:` colour overrides for status. Tokens already switch with the theme.

### Space, radius, elevation

- 4px grid. Common steps: `gap-1.5` inline icon+text, `gap-2` control groups, `gap-5` form fields, `space-y-8` page sections.
- Card padding `p-6` (settings card footer band `px-6`, min 60px); dialog padding `p-6`; sheet padding `px-6`.
- Radius: `rounded-sm` 4 (badges, kbd, checkbox) · `rounded-md` 6 (controls) · `rounded-lg` 8 (cards, menus, popovers) · `rounded-xl` 12 (dialogs, sheets).
- Elevation is borders first: cards `border + shadow-card` (flat), floating `shadow-popover`, modal `shadow-dialog`.
- **Never nest cards.** Inside a card use `divide-y`, a `bg-muted/40` well, or a `ListFrame`.

### Controls — one height system

| Size      | Height | Where                                              |
| --------- | ------ | -------------------------------------------------- |
| `xs`      | 28     | Inline row actions, toolbar micro-buttons          |
| `sm`      | 32     | Toolbars, table toolbars, inspector actions, in-table selects |
| `default` | **36** | Buttons, inputs, selects, segmented tabs           |
| `lg`      | 40     | Prominent form actions, auth inputs                |
| `xl`      | 44     | Auth screens / hero CTAs only                      |

Inputs, `SelectTrigger`, `Button`, `TabsList` (segmented), `SegmentedControl` and `SearchInput` all default to 36px so they align in a row. Icons: 16px in controls (14px at `xs`, 18px at `lg`/`xl`), 18px in the sidebar nav.

Chrome: sidebar 256px by default (resizable 224–360, icon rail 52px) with 36px nav rows; top bar 56px (`--topbar-height: 3.5rem`); page container max-width 1280px.

### Focus, motion

- Focus: 2px `ring-ring/60` with 1px offset (buttons) or a soft 3px halo + brand border (fields). Never remove focus styles.
- Motion: 150ms `ease-snappy` for hover/press; overlays fade+scale 0.97→1 in 200ms; sheets slide with `ease-drawer`. `prefers-reduced-motion` is respected globally.

---

## 2. Primitives (`src/components/ui`)

| Component            | Notes                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------- |
| `Button`             | Variants: `default` (primary, monochrome), `outline` (most secondaries), `secondary`, `ghost`, `ghost-muted` (toolbar/icon buttons), `destructive` (final confirm only), `destructive-outline` (opens a confirm), `brand`, `link`. Sizes `xs/sm/default/lg/xl`, `icon-xs/icon-sm/icon/icon-lg`. `loading` prop shows a spinner. |
| `Input`, `Textarea`  | 36px, `bg-field`, `aria-invalid` turns destructive. `InputGroup` for icon adornments.     |
| `Select*`            | Radix select. **Never** use a native `<select>`. Item check sits on the right.             |
| `Checkbox`, `Switch` | Monochrome (primary) when on. `Switch size="sm"` for dense rows.                          |
| `Field`, `FieldGroup`, `FieldSet`, `FieldDescription` | Label → control → hint/error rhythm. Always associate labels (`htmlFor` + `id`). |
| `Tabs`               | `TabsList` (segmented, default) for page sections on Manage/Account pages and for filters; `variant="underline"` inside editors and for list status filters. `TabsCount` for counts. Nothing sits between a page's tabs and its content. |
| `SegmentedControl`   | Radio-group toggle for view modes, editor modes, locale switching (not tabs).             |
| `Dialog`             | `DialogHeader` / `DialogBody` (scrolls) / `DialogFooter` (full-bleed muted band). Width via `sm:max-w-*`. |
| `AlertDialog`        | Confirmations. Title names the action; description names the consequence.                |
| `Sheet`              | Right slide-over floating 8px from the edge on ≥sm. `SheetHeader` / `SheetBody` / `SheetFooter`. |
| `DropdownMenu`       | 36px items; `variant="destructive"` items; `Sub`, `CheckboxItem`, `RadioItem`, `Shortcut`.  |
| `Popover`, `Tooltip` | `SimpleTooltip content shortcut` for icon buttons.                                         |
| `Table` + `TableFrame` | 40px quiet header (sentence case, no uppercase), 48px rows, hover tint.                  |
| `Badge`              | Quiet by default. `success/warning/destructive/info/brand/outline/neutral/solid`, `dot` prop, `size="sm"`. |
| `Card`               | Flat hairline surface; `CardFooter` is a muted action band.                               |
| `Alert`              | `default/info/success/warning/destructive` tinted callouts with a leading icon.           |
| `Kbd`, `Spinner`, `Skeleton` (shimmer), `Progress`, `Avatar`, `Breadcrumb` (slash separators), `ScrollArea`, `Separator`, `Command` | — |

## 3. Patterns (`src/components/patterns`, `PageHeader`, `EmptyState`)

| Pattern            | Use                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------- |
| `PageHeader`       | Exactly one per page. `title`, `description`, `actions` (primary last), optional `icon`, `eyebrow`, `badge`, and `children` for an underline `TabsList`. |
| `SettingsSection`  | Vercel-style settings card: title/description/content + footer band (`footerHint` left, `footer` actions right). `tone="danger"` for danger zones. |
| `SettingRow`       | Label+description left, control right; stack inside `divide-y`.                         |
| `SectionHeader`    | Heading for a group on a page (not a card).                                              |
| `ListFrame`        | Bordered list with hairline dividers for non-tabular lists.                              |
| `Toolbar`, `SearchInput`, `ToolbarSpacer` | Filter/action bar above lists.                                   |
| `EmptyState`       | `variant="dashed"` standalone, `variant="plain"` inside an existing frame; `size="sm"` in panels. |
| `ErrorState`, `ListSkeleton`, `PageSkeleton` | Query failure + loading placeholders that match final layout. |
| `CodeBlock`, `Code`| Monospace blocks (copyable) and inline id/slug chips.                                    |
| `CopyButton`       | Clipboard with check-mark confirmation.                                                  |
| `StatusDot`, `StatusLabel`, `Stat`, `KeyValueList` | Status + metrics + metadata.                              |
| Filter bar (`components/content-filters`) | `+ Filter` popover (searchable field list → operator/value editor) and removable chips (`Field` muted · operator faint · value). Operators map 1:1 to Core's `filter[key][op]`; gte/lte are inclusive, so labels say "on or before". |
| Per-card save      | Settings pages (Site Settings, Account, Visibility) save per `SettingsSection`: footer **Save Changes** on the right, disabled until that card has edits, spinner while saving, toast after; footer hint shows "● Unsaved changes" while dirty. No floating save bars. When several cards share one API object (Visibility's `seo` / `aeo` / `models`), each card merges only its own fields onto the last saved state, so other cards' edits are neither sent nor lost. |
| Locale picker (`LocalePicker`) | "Add language" combobox: common locales as "Name · code" (already-added hidden), plus "Add custom locale" for any other valid BCP-47 tag (canonicalised, e.g. `de-AT`). Show locales elsewhere as `localeLabel()` → "English (en)". |
| Choice cards (`visibility/controls`) | Radio cards for 3–4 policy options that need a one-line explanation each; arrow keys move selection. Use `SegmentedControl` when labels alone are enough. |

### Page anatomy

```tsx
<>
  <PageHeader title="Webhooks & Logs" description="…" actions={<Button>New Webhook</Button>}>
    <TabsList>…</TabsList>                         {/* when the page has sections; no blurb below it */}
  </PageHeader>
  <div className="space-y-8">
    <Toolbar> <SearchInput …/> <Select …/> <ToolbarSpacer/> <Button …/> </Toolbar>
    <TableFrame><Table>…</Table></TableFrame>      {/* or EmptyState / ListSkeleton */}
  </div>
</>
```

- The shell provides the page container (max-w 1280px, responsive padding). Pages must not add their own outer max-width/padding unless they are intentionally narrower (e.g. `max-w-3xl` forms).
- Row actions: `ghost-muted` `icon-sm` `MoreHorizontal` → `DropdownMenu`, aria-labelled.
- Destructive flows: `destructive-outline` button → `AlertDialog` → `destructive` confirm.
- Secrets shown once: `Alert variant="warning"` + `CodeBlock` + `CopyButton`.

## 4. App shell

- Flat sidebar on `canvas` (site switcher, ⌘K search, Workspace / Content / Manage groups, user menu) and an inset rounded main panel. No status strip in the footer.
- Site mark (`layout/SiteMark`): the public site's icon on a light tile, loaded directly from `site.baseUrl`'s origin (no proxy). It tries the common locations in order (`/favicon.ico`, `/favicon.svg`, `/icon.svg`, PNG/Apple/Android/PWA variants, common asset folders, and the site's sub-path) and remembers the one that worked per browser; a full miss is remembered for an hour. The initial monogram shows while loading and only when no icon loads.
- 56px top bar: sidebar toggle · slash breadcrumbs · page actions slot · global actions.
- Shell slots ([`layout/shell-context.tsx`](src/components/layout/shell-context.tsx)):
  - `useShellLayout({ fullBleed: true })` — the page owns width, padding and scrolling (entry editor). The main area becomes a `flex h-full flex-col` box.
  - `useShellLayout({ title })` — replaces the last breadcrumb (e.g. the entry title).
  - `<TopbarActions>` — portals into the top bar's right side (renders inline outside the shell, e.g. in unit tests).
- `⌘K` command menu, `⌘B` sidebar toggle. Theme: Light / Dark / System (user menu, ⌘K).

## 5. Accessibility & quality rules

- Every input has a programmatic label (`<Label htmlFor>` + `id`, or `aria-label`). Tests target labels.
- Icon-only buttons have `aria-label` (and usually a `SimpleTooltip`).
- No native `<select>`.
- Keyboard: dialogs trap focus, menus are Radix, segmented controls use arrow keys.
- Loading, empty and error states exist for every async view.
- Both themes verified; status colours via tokens only.
