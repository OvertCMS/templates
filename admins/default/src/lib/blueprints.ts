/*
 * Starter Blueprints: what each one installs, and the one installer the Dashboard and Schema Studio
 * share. A blueprint only adds. Models, blocks and forms that already exist stay as they are, and
 * site instructions and Visibility settings are filled in only where nobody has set them.
 *
 * Core already owns the site name, address, languages, robots.txt, sitemap, RSS, llms.txt, default
 * SEO and the site's structured-data identity, so no blueprint models any of those again.
 */
import { ApiError } from "@/api/client";
import { formsApi, schemaApi, sitesApi, visibilityApi } from "@/api/endpoints";
import type {
  CreateFormInput,
  FieldDefinition,
  FieldType,
  ModelVisibilitySettings,
  PostTypeCapabilities,
  SEOVisibilitySettings,
  SiteVisibilityView,
  UpdateSiteVisibilityInput,
} from "@/api/types";
import { errorMessage } from "@/lib/errors";
import { DEFAULT_HONEYPOT_FIELD, isFormsUnsupported } from "@/lib/forms";
import { createEmptyField, sanitizeFieldDefinition } from "@/lib/schema-meta";

export interface BlueprintComponentSpec {
  slug: string;
  label: string;
  instruction: string;
  aiWritable?: boolean;
  fields: FieldDefinition[];
}

export interface BlueprintPostTypeSpec {
  slug: string;
  singularName: string;
  pluralName: string;
  kind: "collection" | "singleton";
  instruction: string;
  urlTemplate?: string;
  displayField?: string;
  slugSourceField?: string;
  capabilities?: PostTypeCapabilities;
  fields: FieldDefinition[];
}

export type BlueprintFormSpec = CreateFormInput & { name: string; description: string };

/** The Visibility settings a blueprint wants. Applied only where the site has not decided already. */
export interface BlueprintVisibilitySpec {
  seo: {
    allowIndexing: boolean;
    /** `{{siteName}}` becomes the site's real name at install: templates only replace `%s`. */
    titleTemplate: string;
    sitemap: boolean;
    rss: boolean;
  };
  aeo: { enabled: boolean; llmsTxtEnabled: boolean; llmsFullEnabled: boolean };
  /** By model slug. */
  models: Record<string, ModelVisibilitySettings>;
}

export interface StarterBlueprint {
  id: string;
  name: string;
  tagline: string;
  description: string;
  components: BlueprintComponentSpec[];
  postTypes: BlueprintPostTypeSpec[];
  forms: BlueprintFormSpec[];
  /** Editorial guidance for the whole site, read by people and AI agents. */
  siteInstruction: string;
  visibility: BlueprintVisibilitySpec;
}

// =============================================================================
// Shared pieces
// =============================================================================

function bf(partial: Partial<FieldDefinition> & { key: string; label: string; type: FieldType }): FieldDefinition {
  return sanitizeFieldDefinition({
    ...createEmptyField(partial.type),
    ...partial,
  });
}

/** The same block in every blueprint, so installing a second one finds it and keeps it. */
const SEO_COMPONENT: BlueprintComponentSpec = {
  slug: "seo",
  label: "SEO & Sharing",
  instruction:
    "Optional overrides for how one page appears in search results and link previews. Leave a field empty to use the page's own title and summary, then the site defaults in Visibility. Fill it in only when the override is better than what the page already says.",
  aiWritable: true,
  fields: [
    bf({
      key: "metaTitle",
      label: "Meta Title",
      type: "string",
      instruction:
        "Search title in 60 characters or fewer, with the main topic in the first few words. Leave out the site name; the title template in Visibility adds it. Leave empty when the page title already works.",
      constraints: { maxLength: 60, trim: true },
    }),
    bf({
      key: "metaDescription",
      label: "Meta Description",
      type: "text",
      instruction:
        "One or two plain sentences, 120–155 characters, that say what the reader will learn or get. Make it specific to this page. No keyword lists, no quotation marks, no \"Click here\".",
      constraints: { maxLength: 155, disallowHtml: true },
    }),
    bf({
      key: "ogImage",
      label: "Share Image",
      type: "image",
      instruction:
        "Picture for link previews, 1200x630. Keep faces and text away from the edges. Alt text describes what is in the picture in one sentence. Leave empty to use the page's cover image or the site default.",
      constraints: { requireAlt: true, minWidth: 1200, minHeight: 630, aspectRatio: "1200:630" },
    }),
    bf({
      key: "canonicalUrl",
      label: "Canonical URL",
      type: "url",
      instruction:
        "Full https:// address of the original, only when this page repeats content first published elsewhere. Leave empty for original content. Never guess an address.",
      constraints: { allowedSchemes: ["https"] },
    }),
    bf({
      key: "noIndex",
      label: "Hide from Search Engines",
      type: "boolean",
      defaultValue: false,
      instruction:
        "Turn on only for pages that should not be found in search, such as a thank-you page or a private offer. Off for everything else. Agents: change this only when asked.",
    }),
  ],
};

const seoField = (): FieldDefinition =>
  bf({
    key: "seo",
    label: "SEO & Sharing",
    type: "object",
    instruction:
      "Optional search and link-preview overrides for this page. Skip it when the title and summary already read well in search results.",
    constraints: { componentRef: SEO_COMPONENT.slug },
  });

const slugField = (instruction: string): FieldDefinition =>
  bf({ key: "slug", label: "Slug", type: "slug", required: true, unique: true, instruction });

const linkFields = (where: string): FieldDefinition[] => [
  bf({
    key: "label",
    label: "Label",
    type: "string",
    required: true,
    instruction: `Text of the ${where} link, one to three words that name the destination, such as "Pricing".`,
    constraints: { maxLength: 40, trim: true },
  }),
  bf({
    key: "href",
    label: "URL",
    type: "url",
    required: true,
    instruction: "A path on this site such as /pricing, or a full https:// address for another site.",
    constraints: { allowRelative: true, allowedSchemes: ["https"] },
  }),
];

const EVERYTHING_ON = { enabled: true, llmsTxtEnabled: true, llmsFullEnabled: true };
const TITLE_TEMPLATE = "%s | {{siteName}}";

// =============================================================================
// Editorial Blog
// =============================================================================

const EDITORIAL_BLOG: StarterBlueprint = {
  id: "editorial-blog",
  name: "Editorial Blog",
  tagline: "Articles with real author profiles, a newsletter signup, RSS and search-ready pages.",
  description: "A focused publication: posts, author profiles and a newsletter signup.",
  siteInstruction: `This site is an independent publication. Write for a curious reader who is short on time.

Voice
- Sound like a knowledgeable person explaining something to a colleague: direct, specific and calm.
- Prefer short sentences, active verbs and concrete examples. Cut filler, hype and clichés.
- Use "you" for the reader. Use "we" only for something the publication itself did or thinks.

Structure
- Answer the main question in the first two sentences, then explain. Search engines and AI assistants quote clear openings.
- Give each H2 one idea and phrase it the way a reader would search for it. Use H3 only inside an H2 section.
- Keep paragraphs to two to four sentences. Use a list only for real steps or parallel items.

Accuracy
- Support claims with a named source, a date or first-hand experience, and link to the original.
- Never invent quotes, numbers, sources or author credentials. If something is uncertain, say so.
- Credit the person who wrote the piece. Every post needs a real author with an up-to-date profile.

Images
- Write alt text that says what the picture shows in one sentence. Do not start with "Image of".`,
  components: [
    SEO_COMPONENT,
    {
      slug: "callout",
      label: "Callout Box",
      instruction:
        "Sets one important point apart from the article text. Use at most one per section and three per article; if everything is highlighted, nothing is. Never repeat a sentence from the paragraph next to it.",
      aiWritable: true,
      fields: [
        bf({
          key: "tone",
          label: "Tone",
          type: "select",
          required: true,
          instruction: "What the callout does for the reader. When unsure, choose Info.",
          constraints: {
            options: [
              { value: "info", label: "Info", instruction: "Background or a definition that helps, but is not essential." },
              { value: "tip", label: "Tip", instruction: "Something the reader can do right away to get a better result." },
              { value: "warning", label: "Warning", instruction: "A mistake, cost or risk the reader should know before going on." },
            ],
          },
        }),
        bf({
          key: "title",
          label: "Title",
          type: "string",
          instruction: "Optional heading of three to eight words that states the point. Sentence case, no full stop.",
          constraints: { maxLength: 80, trim: true },
        }),
        bf({
          key: "body",
          label: "Body",
          type: "text",
          required: true,
          instruction: "One to three sentences, up to 60 words. It should make sense without the surrounding text.",
          constraints: { maxLength: 500, disallowHtml: true },
        }),
      ],
    },
  ],
  postTypes: [
    {
      slug: "authors",
      singularName: "Author",
      pluralName: "Authors",
      kind: "collection",
      instruction:
        "Real people who write for the publication. A profile shows readers and search engines why this person can be trusted on their subject. Create one before publishing their first post, and never invent a person or a credential.",
      urlTemplate: "/authors/{slug}",
      displayField: "name",
      slugSourceField: "name",
      fields: [
        bf({
          key: "name",
          label: "Full Name",
          type: "string",
          required: true,
          requiredOn: "draft",
          filterable: true,
          sortable: true,
          instruction: "The byline exactly as the author wants it published, such as \"Ada Lovelace\". No titles or job roles.",
          constraints: { minLength: 2, maxLength: 120, trim: true },
        }),
        slugField("Lowercase name with hyphens, such as ada-lovelace. Keep it once the profile is published; links depend on it."),
        bf({
          key: "role",
          label: "Role",
          type: "string",
          instruction: "Job title or subject in two to six words, such as \"Senior climate reporter\". Shown under the byline.",
          constraints: { maxLength: 80, trim: true },
        }),
        bf({
          key: "bio",
          label: "Biography",
          type: "text",
          instruction:
            "Two or three sentences in the third person, 40–80 words. Lead with the experience that qualifies this person on their subject. Only facts the author has confirmed.",
          constraints: { maxLength: 600, disallowHtml: true },
        }),
        bf({
          key: "avatar",
          label: "Portrait",
          type: "image",
          instruction: "Square photo of the author's face, at least 400x400. Alt text is their name and a short description, such as \"Ada Lovelace smiling at her desk\".",
          constraints: { requireAlt: true, aspectRatio: "1:1" },
        }),
        bf({
          key: "website",
          label: "Website",
          type: "url",
          instruction: "Optional https:// link to the author's own site or main professional profile. It helps confirm who they are.",
          constraints: { allowedSchemes: ["https"] },
        }),
      ],
    },
    {
      slug: "posts",
      singularName: "Post",
      pluralName: "Posts",
      kind: "collection",
      instruction:
        "Articles for readers who arrive from search, AI answers, RSS or the newsletter. Each post answers one question or makes one argument. Open with the answer, back it up with evidence, and end with what the reader can do next. Check for an existing post on the same question before starting a new one.",
      urlTemplate: "/blog/{slug}",
      displayField: "title",
      slugSourceField: "title",
      fields: [
        bf({
          key: "title",
          label: "Title",
          type: "string",
          required: true,
          requiredOn: "draft",
          filterable: true,
          sortable: true,
          instruction:
            "Headline of 40–70 characters that says what the reader gets. Put the subject early, use sentence case, and promise only what the article delivers.",
          constraints: { minLength: 5, maxLength: 120, trim: true },
        }),
        slugField("Three to six words from the headline, lowercase with hyphens. Leave out dates and filler words. Keep it after publishing."),
        bf({
          key: "excerpt",
          label: "Excerpt",
          type: "text",
          required: true,
          instruction:
            "One or two sentences, 120–160 characters, that state the article's answer. Used on cards, in RSS, in llms.txt and as the default search description, so it must make sense on its own.",
          constraints: { maxLength: 280, disallowHtml: true },
        }),
        bf({
          key: "publishedDate",
          label: "Published Date",
          type: "date",
          required: true,
          filterable: true,
          sortable: true,
          instruction: "The date shown to readers, used to order the blog. Use the day it first goes live and keep it when correcting a typo.",
        }),
        bf({
          key: "author",
          label: "Author",
          type: "reference",
          required: true,
          filterable: true,
          instruction: "The person who wrote the piece. Choose their existing profile, or create one first. Never credit someone who did not write it.",
          constraints: { targets: ["authors"], integrity: "strong" },
        }),
        bf({
          key: "coverImage",
          label: "Cover Image",
          type: "image",
          instruction:
            "Landscape 16:9 image, ideally 1600x900, that shows the subject rather than a generic stock scene. Avoid text in the picture. Alt text describes what is visible in one sentence.",
          constraints: { requireAlt: true, aspectRatio: "16:9" },
        }),
        bf({
          key: "body",
          label: "Body",
          type: "rich_html",
          required: true,
          instruction:
            "The full article, usually 600–1,500 words. Answer the main question in the first two sentences. Start sections at H2, since the title is the page's H1, and never skip a heading level. Link to sources in the sentence that uses them. Add a callout only where it saves the reader a mistake.",
          constraints: {
            strictness: "strict",
            disallowH1: true,
            allowInlineMedia: true,
            allowChecklists: false,
            allowedComponents: ["callout"],
          },
        }),
        seoField(),
      ],
    },
  ],
  forms: [
    {
      slug: "newsletter",
      name: "Newsletter Signup",
      description: "Readers who want new articles by email. Place it at the end of posts and in the footer.",
      fields: [
        { key: "email", label: "Email", type: "email", required: true },
        { key: "name", label: "Name", type: "text" },
      ],
      settings: {
        honeypotField: DEFAULT_HONEYPOT_FIELD,
        rateLimitPerMinute: 5,
        successMessage: "Thanks for subscribing. We'll email you when there's something new to read.",
      },
    },
  ],
  visibility: {
    seo: { allowIndexing: true, titleTemplate: TITLE_TEMPLATE, sitemap: true, rss: true },
    aeo: EVERYTHING_ON,
    models: {
      posts: {
        includeInSitemap: true,
        includeInRss: true,
        includeInLlmsTxt: true,
        includeInLlmsFull: true,
        summaryField: "excerpt",
        bodyField: "body",
      },
      authors: { includeInSitemap: true, includeInRss: false, includeInLlmsTxt: false, includeInLlmsFull: false },
    },
  },
};

// =============================================================================
// Documentation Hub
// =============================================================================

const DOCS_HUB: StarterBlueprint = {
  id: "docs-hub",
  name: "Documentation Hub",
  tagline: "Nested docs pages, notes and a feedback form, written for people and AI assistants.",
  description: "Technical docs in a page tree, with inline notes and reader feedback.",
  siteInstruction: `This site is product documentation. Readers are in the middle of a task and want to get back to it.

Voice
- Be exact and brief. Use the present tense and the imperative: "Run the command", not "You should run".
- Use one name for each thing, exactly as the product shows it. Explain a term the first time it appears.
- No marketing language, no jokes, and no "simply", "just" or "easy".

Structure
- Start each page with one sentence that says what it covers or helps the reader do.
- Give each page one job: a tutorial teaches, a how-to solves a task, a reference lists facts, a concept explains. Do not mix them.
- Write task headings as actions, such as "Rotate an API key". Start at H2 and never skip a level.
- Use numbered lists for steps in order, and one action per step.

Accuracy
- Every command, setting and code sample must work as written against the current version. Never invent options, flags or output.
- State requirements and versions before the first step.
- Make each section understandable on its own. Search and AI assistants often show one section without the rest.

Images
- Use a screenshot only when words are not enough. Alt text says what the reader should notice in it.`,
  components: [
    SEO_COMPONENT,
    {
      slug: "note",
      label: "Documentation Note",
      instruction:
        "Pulls one fact out of the page text so a reader who is skimming will not miss it. Use it for exceptions and consequences, not for steps the reader has to follow. No more than two per section.",
      aiWritable: true,
      fields: [
        bf({
          key: "variant",
          label: "Variant",
          type: "select",
          required: true,
          instruction: "How much is at stake if the reader skips it. When unsure, choose Note.",
          constraints: {
            options: [
              { value: "note", label: "Note", instruction: "Extra detail, a limit or an exception worth knowing." },
              { value: "tip", label: "Tip", instruction: "A faster or safer way to do what the page describes." },
              { value: "caution", label: "Caution", instruction: "Data loss, downtime, cost or a step that cannot be undone. Place it before the step." },
            ],
          },
        }),
        bf({
          key: "title",
          label: "Title",
          type: "string",
          instruction: "Optional heading of two to six words that names the point, such as \"Keys are shown once\". No full stop.",
          constraints: { maxLength: 80, trim: true },
        }),
        bf({
          key: "content",
          label: "Content",
          type: "text",
          required: true,
          instruction: "One to three sentences, up to 60 words. For a caution, say what happens and how to avoid it.",
          constraints: { maxLength: 600, disallowHtml: true },
        }),
      ],
    },
  ],
  postTypes: [
    {
      slug: "docs_pages",
      singularName: "Doc Page",
      pluralName: "Docs Pages",
      kind: "collection",
      instruction:
        "Documentation pages arranged in a tree through Parent Page. Each page covers one task, concept or reference topic. Update an existing page rather than adding a second one on the same topic, and split a page once it does two jobs.",
      urlTemplate: "/docs/{slug}",
      displayField: "title",
      slugSourceField: "title",
      fields: [
        bf({
          key: "title",
          label: "Title",
          type: "string",
          required: true,
          requiredOn: "draft",
          filterable: true,
          sortable: true,
          instruction:
            "The topic in 60 characters or fewer, as a reader would search for it. Actions for tasks (\"Configure backups\"), nouns for reference (\"Environment variables\"). Sentence case.",
          constraints: { maxLength: 100, trim: true },
        }),
        slugField("Short, lowercase and hyphenated, such as configure-backups. Keep it after publishing; other pages and bookmarks point to it."),
        bf({
          key: "summary",
          label: "Summary",
          type: "text",
          required: true,
          instruction:
            "One sentence, 80–160 characters, that says what the page helps the reader do or look up. Used in navigation, search results and llms.txt. Do not start with \"This page\".",
          constraints: { maxLength: 240, disallowHtml: true },
        }),
        bf({
          key: "parent",
          label: "Parent Page",
          type: "reference",
          filterable: true,
          instruction: "The page this one sits under in the sidebar. Leave empty for a top-level section. Keep the tree to three levels, and never choose the page itself.",
          constraints: { targets: ["docs_pages"], integrity: "weak" },
        }),
        bf({
          key: "navOrder",
          label: "Navigation Order",
          type: "number",
          sortable: true,
          instruction: "Position among pages with the same parent; lower comes first. Count in tens (10, 20, 30) so a page can be added between two others.",
          constraints: { integer: true, min: 0 },
        }),
        bf({
          key: "body",
          label: "Body",
          type: "rich_html",
          required: true,
          instruction:
            "The documentation itself. Open with what the page covers, then requirements, then the steps or reference. Start sections at H2, since the title is the page's H1. Put commands and code in code blocks with their language set. Add a note only for something the reader must not miss.",
          constraints: {
            strictness: "strict",
            disallowH1: true,
            allowInlineMedia: true,
            allowChecklists: false,
            allowedComponents: ["note"],
          },
        }),
        seoField(),
      ],
    },
    {
      slug: "docs-config",
      singularName: "Docs Config",
      pluralName: "Docs Config",
      kind: "singleton",
      instruction:
        "Links shown around every docs page. The product name, address and default SEO come from Site Settings and Visibility, so do not repeat them here.",
      fields: [
        bf({
          key: "supportUrl",
          label: "Support URL",
          type: "url",
          instruction: "Full https:// address where a stuck reader can get help from a person: a help desk, forum or community chat.",
          constraints: { allowedSchemes: ["https"] },
        }),
        bf({
          key: "githubUrl",
          label: "GitHub URL",
          type: "url",
          instruction: "Full https:// address of the public repository. Leave empty when the source is not public; the site then hides the link.",
          constraints: { allowedSchemes: ["https"] },
        }),
      ],
    },
  ],
  forms: [
    {
      slug: "docs-feedback",
      name: "Docs Feedback",
      description: "\"Was this page helpful?\" at the end of every docs page. Each submission records the page it came from when the browser shares it.",
      fields: [
        { key: "helpful", label: "Was this page helpful?", type: "select", required: true, options: ["yes", "no"] },
        { key: "comment", label: "What could be better?", type: "textarea" },
      ],
      settings: {
        honeypotField: DEFAULT_HONEYPOT_FIELD,
        rateLimitPerMinute: 10,
        successMessage: "Thanks. Your feedback helps us improve these docs.",
      },
    },
  ],
  visibility: {
    seo: { allowIndexing: true, titleTemplate: TITLE_TEMPLATE, sitemap: true, rss: false },
    aeo: EVERYTHING_ON,
    models: {
      docs_pages: {
        includeInSitemap: true,
        includeInRss: false,
        includeInLlmsTxt: true,
        includeInLlmsFull: true,
        summaryField: "summary",
        bodyField: "body",
      },
      "docs-config": { includeInSitemap: false, includeInRss: false, includeInLlmsTxt: false, includeInLlmsFull: false },
    },
  },
};

// =============================================================================
// Company Marketing Site
// =============================================================================

const COMPANY_MARKETING: StarterBlueprint = {
  id: "company-marketing",
  name: "Company Marketing Site",
  tagline: "Landing pages built from sections, with FAQs, calls to action, contact and signup forms.",
  description: "Section-based landing pages, site navigation, and forms that turn visits into leads.",
  siteInstruction: `This site explains what the company offers and helps the right visitor take the next step.

Voice
- Write the way a good salesperson talks to one customer: clear, confident and honest.
- Lead with what the customer gets, then explain how it works. Use "you" more than "we".
- Replace adjectives with proof: a number, a customer, an example. Avoid "innovative", "seamless", "world-class" and similar words.

Structure
- The first screen must say what this is, who it is for and what to do next.
- Give each page one goal and one main call to action, repeated in the same words.
- Build sections in this order unless there is a reason not to: hero, benefits, detail, FAQ, call to action.
- Write headings that make sense when read alone. A visitor who only skims them should understand the offer.

FAQs
- Use questions customers really ask, in their words. Answer in the first sentence, then add detail.
- Search engines and AI assistants quote these answers directly, so each must be correct on its own.

Accuracy
- Never invent customers, quotes, awards, prices, statistics or guarantees. Ask for the fact or leave it out.

Images
- Show the real product, place or people. Write alt text that says what the picture shows in one sentence.`,
  components: [
    SEO_COMPONENT,
    {
      slug: "cta_banner",
      label: "CTA Banner",
      instruction:
        "Asks the visitor to take one next step. Use one near the end of a page, and only repeat it higher up on long pages. It should ask for the same action as the page's hero.",
      aiWritable: true,
      fields: [
        bf({
          key: "headline",
          label: "Headline",
          type: "string",
          required: true,
          instruction: "Four to ten words on what the visitor gains by acting, such as \"See your first report today\". Sentence case.",
          constraints: { maxLength: 90, trim: true },
        }),
        bf({
          key: "subheadline",
          label: "Subheadline",
          type: "text",
          instruction: "One sentence, up to 25 words, that removes a doubt: how long it takes, what it costs, what happens next.",
          constraints: { maxLength: 200, disallowHtml: true },
        }),
        bf({
          key: "buttonLabel",
          label: "Button Label",
          type: "string",
          required: true,
          instruction: "Two to four words that start with a verb and name the result, such as \"Book a demo\". Never \"Submit\" or \"Click here\".",
          constraints: { maxLength: 40, trim: true },
        }),
        bf({
          key: "buttonUrl",
          label: "Button URL",
          type: "url",
          required: true,
          instruction: "Where the button goes: a path such as /contact, or a full https:// address. It must do what the label says.",
          constraints: { allowRelative: true, allowedSchemes: ["https"] },
        }),
      ],
    },
    {
      slug: "faq_item",
      label: "FAQ Item",
      instruction:
        "One question and its answer. The site can publish these as FAQ structured data, and AI assistants may quote them word for word, so the answer must match what visitors see and be true on its own.",
      aiWritable: true,
      fields: [
        bf({
          key: "question",
          label: "Question",
          type: "string",
          required: true,
          instruction: "A real customer question in their words, ending with a question mark, such as \"Can I cancel at any time?\". One question only.",
          constraints: { maxLength: 160, trim: true },
        }),
        bf({
          key: "answer",
          label: "Answer",
          type: "text",
          required: true,
          instruction: "Give the answer in the first sentence, then up to three sentences of detail. 30–80 words, plain text, no sales pitch.",
          constraints: { maxLength: 800, disallowHtml: true },
        }),
      ],
    },
  ],
  postTypes: [
    {
      slug: "pages",
      singularName: "Page",
      pluralName: "Pages",
      kind: "collection",
      instruction:
        "Marketing and landing pages built from sections. Each page speaks to one audience and has one goal. Start with a hero, end with a call to action, and use only the sections that help the visitor decide.",
      urlTemplate: "/{slug}",
      displayField: "title",
      slugSourceField: "title",
      fields: [
        bf({
          key: "title",
          label: "Page Title",
          type: "string",
          required: true,
          requiredOn: "draft",
          filterable: true,
          sortable: true,
          instruction: "Names the page in 60 characters or fewer, for browser tabs, search and the entry list. Say what the page offers, not just \"Home\" or \"Services\".",
          constraints: { maxLength: 120, trim: true },
        }),
        slugField("One to three words that become the address, such as pricing or for-agencies. Lowercase with hyphens. Keep it after publishing."),
        bf({
          key: "summary",
          label: "Summary",
          type: "text",
          required: true,
          instruction:
            "One or two sentences, 120–160 characters: what the page offers and who it is for. Used as the default search description and in llms.txt, not shown on the page itself.",
          constraints: { maxLength: 280, disallowHtml: true },
        }),
        bf({
          key: "blocks",
          label: "Page Sections",
          type: "list",
          required: true,
          instruction: "Sections from top to bottom. Begin with exactly one hero and finish with a call to action. Four to seven sections suit most pages.",
          constraints: {
            minItems: 1,
            of: {
              variants: [
                {
                  type: "hero",
                  label: "Hero",
                  instruction: "The first screen. Use once, at the top of every page.",
                  fields: [
                    bf({
                      key: "heading",
                      label: "Heading",
                      type: "string",
                      required: true,
                      instruction: "The page's only H1: what the visitor gets, in 4–12 words. Clear beats clever.",
                      constraints: { maxLength: 100, trim: true },
                    }),
                    bf({
                      key: "subheading",
                      label: "Subheading",
                      type: "text",
                      instruction: "One or two sentences, up to 35 words, on who it is for and how it works. Do not repeat the heading.",
                      constraints: { maxLength: 260, disallowHtml: true },
                    }),
                    bf({
                      key: "image",
                      label: "Image",
                      type: "image",
                      instruction: "The real product, place or people, at least 1200 pixels wide. Alt text says what it shows in one sentence.",
                      constraints: { requireAlt: true },
                    }),
                    bf({
                      key: "ctaLabel",
                      label: "Button Label",
                      type: "string",
                      instruction: "The page's main action in two to four words, starting with a verb. Fill in Button URL too, or leave both empty.",
                      constraints: { maxLength: 40, trim: true },
                    }),
                    bf({
                      key: "ctaUrl",
                      label: "Button URL",
                      type: "url",
                      instruction: "Where the hero button goes: a path such as /contact, or a full https:// address.",
                      constraints: { allowRelative: true, allowedSchemes: ["https"] },
                    }),
                  ],
                },
                {
                  type: "features",
                  label: "Features",
                  instruction: "Three to six short benefits side by side. Use when the points are equal and easy to scan.",
                  fields: [
                    bf({
                      key: "heading",
                      label: "Heading",
                      type: "string",
                      required: true,
                      instruction: "H2 that sums up what the benefits add up to, in 3–10 words. Not just \"Features\".",
                      constraints: { maxLength: 100, trim: true },
                    }),
                    bf({
                      key: "items",
                      label: "Items",
                      type: "list",
                      required: true,
                      instruction: "Three to six benefits, the most important first. Give each about the same length.",
                      constraints: {
                        minItems: 1,
                        maxItems: 12,
                        of: {
                          type: "object",
                          fields: [
                            bf({
                              key: "title",
                              label: "Title",
                              type: "string",
                              required: true,
                              instruction: "The benefit in two to six words, such as \"Invoices sent for you\".",
                              constraints: { maxLength: 70, trim: true },
                            }),
                            bf({
                              key: "description",
                              label: "Description",
                              type: "text",
                              required: true,
                              instruction: "One or two sentences, up to 30 words, on how it works or what it saves the customer.",
                              constraints: { maxLength: 240, disallowHtml: true },
                            }),
                          ],
                        },
                      },
                    }),
                  ],
                },
                {
                  type: "rich_section",
                  label: "Rich Content",
                  instruction: "Longer explanation in formatted text. Use for a story, a comparison or detail that does not fit short feature items.",
                  fields: [
                    bf({
                      key: "content",
                      label: "Content",
                      type: "rich_html",
                      required: true,
                      instruction: "100–300 words that start with an H2. Use H3 for sub-points and keep paragraphs to three sentences. The hero holds the only H1.",
                      constraints: { strictness: "strict", disallowH1: true, allowInlineMedia: true, allowChecklists: false },
                    }),
                  ],
                },
                {
                  type: "faq",
                  label: "FAQ",
                  instruction: "Questions that stop people from acting: price, setup, commitment, support. Place it just before the final call to action.",
                  fields: [
                    bf({
                      key: "heading",
                      label: "Heading",
                      type: "string",
                      instruction: "H2 above the questions, such as \"Questions about pricing\". Name the subject when the page has one.",
                      constraints: { maxLength: 100, trim: true },
                    }),
                    bf({
                      key: "items",
                      label: "Questions",
                      type: "list",
                      required: true,
                      instruction: "Three to eight questions, the most common first. Do not repeat a question that another page already answers.",
                      constraints: { minItems: 1, maxItems: 20, of: { componentRef: "faq_item" } },
                    }),
                  ],
                },
                {
                  type: "cta",
                  label: "Call to Action",
                  instruction: "Closes the page by asking for its one main action. Use once, as the last section.",
                  componentRef: "cta_banner",
                },
              ],
            },
          },
        }),
        seoField(),
      ],
    },
    {
      slug: "navigation",
      singularName: "Navigation",
      pluralName: "Navigation",
      kind: "singleton",
      instruction:
        "Links in the header and footer of every page. The site's name and logo come from Site Settings and Visibility. Link only to pages that are published.",
      fields: [
        bf({
          key: "links",
          label: "Header Links",
          type: "list",
          instruction: "Three to six main destinations, in the order visitors need them. Leave out the home page; the logo links there.",
          constraints: { maxItems: 8, of: { type: "object", fields: linkFields("header") } },
        }),
        bf({
          key: "ctaLabel",
          label: "Header Button Label",
          type: "string",
          instruction: "The site's main action in two or three words, such as \"Book a demo\". Use the same words as the page heroes.",
          constraints: { maxLength: 30, trim: true },
        }),
        bf({
          key: "ctaUrl",
          label: "Header Button URL",
          type: "url",
          instruction: "Where the header button goes: a path such as /contact, or a full https:// address. Fill in the label too.",
          constraints: { allowRelative: true, allowedSchemes: ["https"] },
        }),
        bf({
          key: "footerLinks",
          label: "Footer Links",
          type: "list",
          instruction: "Everything a visitor may look for at the bottom of a page: contact, privacy, terms, social profiles. Up to twelve.",
          constraints: { maxItems: 12, of: { type: "object", fields: linkFields("footer") } },
        }),
      ],
    },
  ],
  forms: [
    {
      slug: "contact",
      name: "Contact Us",
      description: "Questions and sales enquiries from the contact page.",
      fields: [
        { key: "name", label: "Name", type: "text", required: true },
        { key: "email", label: "Email", type: "email", required: true },
        { key: "message", label: "Message", type: "textarea", required: true },
      ],
      settings: {
        honeypotField: DEFAULT_HONEYPOT_FIELD,
        rateLimitPerMinute: 5,
        successMessage: "Thanks for your message. We'll get back to you soon.",
      },
    },
    {
      slug: "waitlist",
      name: "Newsletter & Updates",
      description: "People who want product news or early access. Place it in the footer or on launch pages.",
      fields: [{ key: "email", label: "Email", type: "email", required: true }],
      settings: {
        honeypotField: DEFAULT_HONEYPOT_FIELD,
        rateLimitPerMinute: 5,
        successMessage: "You're on the list. We'll email you when there's news.",
      },
    },
  ],
  visibility: {
    seo: { allowIndexing: true, titleTemplate: TITLE_TEMPLATE, sitemap: true, rss: false },
    aeo: EVERYTHING_ON,
    models: {
      pages: {
        includeInSitemap: true,
        includeInRss: false,
        includeInLlmsTxt: true,
        includeInLlmsFull: true,
        summaryField: "summary",
      },
      navigation: { includeInSitemap: false, includeInRss: false, includeInLlmsTxt: false, includeInLlmsFull: false },
    },
  },
};

export const STARTER_BLUEPRINTS: readonly StarterBlueprint[] = [EDITORIAL_BLOG, DOCS_HUB, COMPANY_MARKETING];

// =============================================================================
// Visibility merge
// =============================================================================

/** Core's `titleTemplate` limit. */
const MAX_TITLE_TEMPLATE_BYTES = 200;

/** RSS still exactly as Core ships it, with no other collection in the feed: nobody uses it yet. */
function rssIsUntouched(blueprint: StarterBlueprint, view: SiteVisibilityView): boolean {
  const { enabled, title, description, maxItems } = view.visibility.seo.rss;
  const atDefaults = enabled && !title && !description && (maxItems === 25 || !maxItems);
  const feedsRss = view.models.some((m) => !(m.slug in blueprint.visibility.models) && m.effective.includeInRss);
  return atDefaults && !feedsRss;
}

/**
 * What to change in Visibility for this blueprint, touching only what the site has left unset.
 *
 * Core turns indexing, the sitemap, RSS and llms.txt on for a new site, so one that is off was
 * switched off by someone: it stays off and is reported in `keptOff`. The only switch a blueprint
 * turns off is RSS, on a site whose feed would be empty.
 *
 * Core replaces each section it is sent, so each one goes back whole, and not at all when nothing
 * in it changes.
 */
export function mergeBlueprintVisibility(
  blueprint: StarterBlueprint,
  view: SiteVisibilityView,
): { update: UpdateSiteVisibilityInput | null; keptOff: string[] } {
  const want = blueprint.visibility;
  const { seo, aeo } = view.visibility;
  const update: UpdateSiteVisibilityInput = {};

  const nextSeo: SEOVisibilitySettings = { ...seo };
  const siteName = view.siteName?.trim();
  if (!seo.titleTemplate?.trim() && siteName) {
    const template = want.seo.titleTemplate.replace("{{siteName}}", () => siteName);
    if (new TextEncoder().encode(template).length <= MAX_TITLE_TEMPLATE_BYTES) nextSeo.titleTemplate = template;
  }
  if (!want.seo.rss && rssIsUntouched(blueprint, view)) nextSeo.rss = { ...seo.rss, enabled: false };
  if (nextSeo.titleTemplate !== seo.titleTemplate || nextSeo.rss !== seo.rss) update.seo = nextSeo;

  // Core refuses rules for a model that no longer exists, or a field the model does not have.
  const current = view.visibility.models ?? {};
  const models: Record<string, ModelVisibilitySettings> = {};
  let modelsChanged = false;
  for (const model of view.models) {
    const existing = current[model.slug];
    const rule = want.models[model.slug];
    if (existing) models[model.slug] = existing;
    if (!rule) continue;
    const usable: ModelVisibilitySettings = { ...rule };
    if (usable.summaryField && !model.summaryCandidates.includes(usable.summaryField)) delete usable.summaryField;
    if (usable.bodyField && !model.bodyCandidates.includes(usable.bodyField)) delete usable.bodyField;
    const missing = Object.fromEntries(
      Object.entries(usable).filter(([key]) => {
        const value = existing?.[key as keyof ModelVisibilitySettings];
        return value === undefined || value === null || value === "";
      }),
    );
    if (Object.keys(missing).length === 0) continue;
    models[model.slug] = { ...missing, ...stripUnset(existing) };
    modelsChanged = true;
  }
  if (modelsChanged) update.models = models;

  const keptOff = [
    want.seo.allowIndexing && !seo.allowIndexing && "search indexing",
    want.seo.sitemap && !seo.sitemap.enabled && "the sitemap",
    want.seo.rss && !seo.rss.enabled && "the RSS feed",
    want.aeo.enabled && !aeo.enabled && "AI visibility",
    want.aeo.llmsTxtEnabled && aeo.enabled && !aeo.llmsTxtEnabled && "llms.txt",
    want.aeo.llmsFullEnabled && aeo.enabled && !aeo.llmsFullEnabled && "llms-full.txt",
  ].filter((v): v is string => Boolean(v));

  return { update: update.seo || update.models ? update : null, keptOff };
}

function stripUnset(rule: ModelVisibilitySettings | undefined): ModelVisibilitySettings {
  return Object.fromEntries(Object.entries(rule ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== ""));
}

// =============================================================================
// Installer
// =============================================================================

export interface BlueprintInstallResult {
  /** Labels of what was added. */
  created: string[];
  /** Labels of what was already there and left alone. */
  existing: string[];
  /** Whether the site had no instructions and now has the blueprint's. */
  instructionSet: boolean;
  visibilityUpdated: boolean;
  /** Things worth telling the person that are not failures. */
  notes: string[];
  errors: string[];
}

const statusOf = (err: unknown) => (err instanceof ApiError ? err.status : undefined);

/**
 * Installs a blueprint. Safe to run again: it adds what is missing and never changes or removes what
 * is there. One failure does not stop the rest, so a second run can finish the job.
 */
export async function applyStarterBlueprint(
  siteSlug: string,
  blueprint: StarterBlueprint,
): Promise<BlueprintInstallResult> {
  const result: BlueprintInstallResult = {
    created: [],
    existing: [],
    instructionSet: false,
    visibilityUpdated: false,
    notes: [],
    errors: [],
  };
  const fail = (label: string, err: unknown) => result.errors.push(`${label}: ${errorMessage(err, "failed")}`);
  const add = async (label: string, create: () => Promise<unknown>) => {
    try {
      await create();
      result.created.push(label);
    } catch (err) {
      if (statusOf(err) === 409) result.existing.push(label);
      else fail(label, err);
    }
  };

  // Blocks first, so models can use them; models in order, so references find their target.
  for (const comp of blueprint.components) await add(comp.label, () => schemaApi.createComponent(siteSlug, comp));
  for (const pt of blueprint.postTypes) await add(pt.pluralName, () => schemaApi.createPostType(siteSlug, pt));

  for (const form of blueprint.forms) {
    try {
      await formsApi.create(siteSlug, form);
      result.created.push(form.name);
    } catch (err) {
      if (isFormsUnsupported(err)) {
        result.notes.push("Forms were skipped: they need OvertCMS Core 0.4 or later.");
        break;
      }
      if (statusOf(err) === 403) {
        result.notes.push("Forms were skipped: your role can't create them.");
        break;
      }
      if (statusOf(err) === 409) result.existing.push(form.name);
      else fail(form.name, err);
    }
  }

  try {
    const { site } = await sitesApi.get(siteSlug);
    if (!site.instruction?.trim()) {
      await sitesApi.update(siteSlug, { instruction: blueprint.siteInstruction });
      result.instructionSet = true;
    }
  } catch (err) {
    if (statusOf(err) === 403) result.notes.push("Site instructions were skipped: your role can't change site settings.");
    else fail("Site instructions", err);
  }

  // Last, because Core only takes rules for models that exist.
  try {
    const { update, keptOff } = mergeBlueprintVisibility(blueprint, await visibilityApi.get(siteSlug));
    if (update) {
      await visibilityApi.update(siteSlug, update);
      result.visibilityUpdated = true;
    }
    if (keptOff.length > 0) result.notes.push(`Left off, as set in Visibility: ${keptOff.join(", ")}.`);
  } catch (err) {
    if (statusOf(err) === 403) result.notes.push("Visibility was skipped: your role can't change it.");
    else if (statusOf(err) === 404) result.notes.push("Visibility was skipped: this version of OvertCMS Core doesn't have it.");
    else fail("Visibility", err);
  }

  return result;
}
