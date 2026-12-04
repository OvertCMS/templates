import type { Element, ElementContent, Properties, Root, RootContent } from "hast";
import { toString } from "hast-util-to-string";
import { visit, SKIP } from "unist-util-visit";
import { codeLanguage, codeMetaString, labelOf, languageOf, parseMeta } from "./shiki";

/**
 * Turns the documentation components used in the CMS bodies (Mintlify-compatible MDX:
 * <Note>, <Card>, <Steps>, <Tabs>, <Accordion>, <CodeGroup> and friends) plus GitHub
 * alerts (`> [!NOTE]`) into plain, styled HTML. Runs on hast, so it works for both the
 * Markdown and the rich HTML input paths.
 */

type Kind = "note" | "info" | "tip" | "check" | "warning" | "danger";

const CALLOUTS: Record<string, { kind: Kind; label: string }> = {
  note: { kind: "note", label: "Note" },
  info: { kind: "info", label: "Info" },
  tip: { kind: "tip", label: "Tip" },
  check: { kind: "check", label: "Check" },
  success: { kind: "check", label: "Success" },
  warning: { kind: "warning", label: "Warning" },
  caution: { kind: "warning", label: "Caution" },
  important: { kind: "warning", label: "Important" },
  danger: { kind: "danger", label: "Danger" },
  error: { kind: "danger", label: "Error" },
};

function el(tagName: string, properties: Properties, children: ElementContent[] = []): Element {
  return { type: "element", tagName, properties, children };
}

function txt(value: string): ElementContent {
  return { type: "text", value };
}

function prop(node: Element, name: string): string | undefined {
  const value = node.properties?.[name];
  if (value === undefined || value === null || value === false) return undefined;
  if (Array.isArray(value)) return value.join(" ");
  return String(value);
}

function isElement(node: RootContent | ElementContent | undefined, tag?: string): node is Element {
  return Boolean(node && node.type === "element" && (!tag || node.tagName === tag));
}

function elementChildren(node: Element, tag: string): Element[] {
  return node.children.filter((c): c is Element => isElement(c, tag));
}

let uid = 0;
function nextId(prefix: string) {
  uid = (uid + 1) % 1_000_000;
  return `${prefix}-${uid.toString(36)}`;
}

function callout(kind: Kind, label: string, children: ElementContent[], title?: string): Element {
  return el("aside", { className: ["callout"], dataKind: kind }, [
    el("p", { className: ["callout-label"] }, [
      el("span", { className: ["callout-mark"], ariaHidden: "true" }),
      txt(title ?? label),
    ]),
    el("div", { className: ["callout-body"] }, children),
  ]);
}

function card(node: Element): Element {
  const title = prop(node, "title");
  const href = prop(node, "href");
  const body: ElementContent[] = [];
  if (title) body.push(el("span", { className: ["card-title"] }, [txt(title)]));
  if (node.children.length) body.push(el("span", { className: ["card-body"] }, node.children));
  const external = href ? /^https?:\/\//.test(href) : false;
  if (href) {
    return el("a", { className: ["card"], href, ...(external ? { rel: ["noopener"] } : {}) }, body);
  }
  return el("div", { className: ["card"] }, body);
}

function cards(children: ElementContent[], cols?: string): Element {
  const n = Math.min(Math.max(Number(cols) || 2, 1), 4);
  return el("div", { className: ["cards"], dataCols: String(n) }, children);
}

function tabs(panels: { title: string; children: ElementContent[] }[], className = "tabs"): Element {
  const id = nextId("tabs");
  const list = el(
    "div",
    { className: ["tab-list"], role: "tablist" },
    panels.map((panel, i) =>
      el(
        "button",
        {
          type: "button",
          role: "tab",
          id: `${id}-t${i}`,
          ariaControls: [`${id}-p${i}`],
          ariaSelected: i === 0 ? "true" : "false",
          tabIndex: i === 0 ? 0 : -1,
        },
        [txt(panel.title)],
      ),
    ),
  );
  const bodies = panels.map((panel, i) =>
    el(
      "div",
      {
        className: ["tab-panel"],
        role: "tabpanel",
        id: `${id}-p${i}`,
        ariaLabelledBy: [`${id}-t${i}`],
        hidden: i !== 0,
      },
      panel.children,
    ),
  );
  return el("div", { className: [className], dataTabs: "" }, [list, ...bodies]);
}

function codeGroup(node: Element): Element {
  const panels = node.children
    .filter((c): c is Element => isElement(c, "pre"))
    .map((pre, i) => {
      const code = pre.children.find((c): c is Element => isElement(c, "code"));
      const meta = parseMeta(code ? codeMetaString(code) : undefined);
      const lang = languageOf(code ? codeLanguage(code) : undefined);
      return { title: meta.title ?? (lang === "text" ? `Example ${i + 1}` : labelOf(lang)), children: [pre] };
    });
  if (!panels.length) return el("div", {}, node.children);
  return tabs(panels, "tabs code-group");
}

function field(node: Element, kind: "param" | "response"): Element {
  const name =
    prop(node, "path") ?? prop(node, "query") ?? prop(node, "body") ?? prop(node, "header") ?? prop(node, "name") ?? "";
  const location = ["path", "query", "body", "header"].find((k) => prop(node, k) !== undefined);
  const type = prop(node, "type");
  const required = node.properties?.required !== undefined && node.properties?.required !== false;
  const def = prop(node, "default");
  const meta: ElementContent[] = [];
  if (type) meta.push(el("span", { className: ["field-type"] }, [txt(type)]));
  if (location && kind === "param") meta.push(el("span", { className: ["field-in"] }, [txt(location)]));
  if (required) meta.push(el("span", { className: ["field-required"] }, [txt("required")]));
  if (def) meta.push(el("span", { className: ["field-default"] }, [txt(`default ${def}`)]));
  return el("div", { className: ["field"] }, [
    el("div", { className: ["field-head"] }, [el("code", { className: ["field-name"] }, [txt(name)]), ...meta]),
    el("div", { className: ["field-body"] }, node.children),
  ]);
}

function transform(node: Element): Element | ElementContent[] | null {
  const name = node.tagName.toLowerCase();
  const calloutSpec = CALLOUTS[name];
  if (calloutSpec) return callout(calloutSpec.kind, calloutSpec.label, node.children, prop(node, "title"));

  switch (name) {
    case "cardgroup":
    case "columns":
      return cards(node.children, prop(node, "cols"));
    case "card":
      return card(node);
    case "steps":
      return el(
        "ol",
        { className: ["steps"] },
        node.children.filter((c) => isElement(c) || (c.type === "text" && c.value.trim())),
      );
    case "step": {
      const title = prop(node, "title");
      return el("li", { className: ["step"] }, [
        ...(title ? [el("p", { className: ["step-title"] }, [txt(title)])] : []),
        el("div", { className: ["step-body"] }, node.children),
      ]);
    }
    case "tabs": {
      const panels = elementChildren(node, "tab").map((tab, i) => ({
        title: prop(tab, "title") ?? `Tab ${i + 1}`,
        children: tab.children,
      }));
      return panels.length ? tabs(panels) : node.children;
    }
    case "tab":
      return el("div", { className: ["tab-panel"] }, node.children);
    case "codegroup":
      return codeGroup(node);
    case "accordiongroup":
      return el("div", { className: ["accordions"] }, node.children);
    case "accordion":
    case "expandable": {
      const title = prop(node, "title") ?? (name === "expandable" ? "Show more" : "Details");
      const open = node.properties?.defaultOpen !== undefined && node.properties?.defaultOpen !== "false";
      return el("details", { className: ["accordion"], open }, [
        el("summary", {}, [el("span", {}, [txt(title)])]),
        el("div", { className: ["accordion-body"] }, node.children),
      ]);
    }
    case "frame": {
      const caption = prop(node, "caption");
      return el("figure", { className: ["frame"] }, [
        ...node.children,
        ...(caption ? [el("figcaption", {}, [txt(caption)])] : []),
      ]);
    }
    case "paramfield":
      return field(node, "param");
    case "responsefield":
      return field(node, "response");
    case "tooltip":
      return el("span", { className: ["tooltip"], title: prop(node, "tip") ?? "" }, node.children);
    case "icon":
      return null;
    case "script":
      return null;
    default:
      return undefined as unknown as Element;
  }
}

const COMPONENT_NAMES = new Set([
  ...Object.keys(CALLOUTS),
  "cardgroup",
  "columns",
  "card",
  "steps",
  "step",
  "tabs",
  "tab",
  "codegroup",
  "accordiongroup",
  "accordion",
  "expandable",
  "frame",
  "paramfield",
  "responsefield",
  "tooltip",
  "icon",
  "script",
]);

const BLOCKS = new Set(["aside", "div", "ol", "ul", "details", "figure", "table", "pre", "blockquote", "section"]);

/** `> [!NOTE]` style alerts, as GitHub renders them. */
function alert(node: Element): Element | null {
  const first = node.children.find((c): c is Element => isElement(c, "p"));
  const head = first?.children[0];
  if (!first || !head || head.type !== "text") return null;
  const match = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|INFO|DANGER)\]\s*/i.exec(head.value);
  if (!match?.[1]) return null;
  const spec = CALLOUTS[match[1].toLowerCase()];
  if (!spec) return null;
  head.value = head.value.slice(match[0].length);
  if (!head.value && first.children[1]?.type === "element" && (first.children[1] as Element).tagName === "br") {
    first.children.splice(1, 1);
  }
  if (!toString(first).trim()) node.children.splice(node.children.indexOf(first), 1);
  return callout(spec.kind, spec.label, node.children);
}

export function rehypeComponents() {
  return (tree: Root) => {
    // Post-order, so nested components (Card inside CardGroup, Step inside Steps) are
    // converted before the parent looks at its children.
    const walk = (parent: Root | Element) => {
      for (let i = 0; i < parent.children.length; i++) {
        const child = parent.children[i];
        if (!child || child.type !== "element") continue;
        walk(child);
        const name = child.tagName.toLowerCase();
        if (name === "blockquote") {
          const converted = alert(child);
          if (converted) parent.children[i] = converted;
          continue;
        }
        if (!COMPONENT_NAMES.has(name)) continue;
        // <Tab> is read by its <Tabs> parent, which needs the title attribute intact.
        if (name === "tab" && parent.type === "element" && parent.tagName === "tabs") continue;
        const out = transform(child);
        if (out === null) {
          parent.children.splice(i, 1);
          i--;
        } else if (Array.isArray(out)) {
          parent.children.splice(i, 1, ...out);
          i += out.length - 1;
        } else if (out) {
          parent.children[i] = out;
        }
      }
    };
    walk(tree);

    // A block component written inline (`<Tip>text</Tip>` inside a paragraph) would leave
    // a block inside <p>, which browsers split apart. Promote such paragraphs to <div>.
    visit(tree, "element", (node) => {
      if (node.tagName !== "p") return;
      if (node.children.some((c) => isElement(c) && BLOCKS.has(c.tagName))) {
        node.tagName = "div";
        node.properties = { ...node.properties, className: ["block"] };
      }
    });

    // Unknown capitalised components from MDX: keep their content, drop the wrapper.
    visit(tree, "element", (node, index, parent) => {
      if (index === undefined || !parent) return;
      if ((node.data as { component?: boolean } | undefined)?.component && !COMPONENT_NAMES.has(node.tagName)) {
        parent.children.splice(index, 1, ...node.children);
        return [SKIP, index];
      }
      return undefined;
    });
  };
}
