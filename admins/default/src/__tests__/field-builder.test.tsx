import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Component, FieldDefinition, PostType } from "@/api/types";
import { FieldBuilder } from "@/components/schema/FieldBuilder";

const MOCK_COMPONENTS: Component[] = [
  {
    id: "comp-callout",
    siteId: "site-1",
    slug: "callout",
    label: "Callout Box",
    instruction: "Highlight key info.",
    aiWritable: true,
    fields: [],
    schemaVersion: 1,
    schemaFingerprint: "fp-comp-1",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];

const MOCK_POST_TYPES: PostType[] = [
  {
    id: "pt-authors",
    siteId: "site-1",
    slug: "authors",
    singularName: "Author",
    pluralName: "Authors",
    kind: "collection",
    instruction: "Authors",
    capabilities: { draft: true, publish: true, schedule: true, delete: true, localize: false },
    urlTemplate: "/authors/{slug}",
    displayField: "name",
    slugSourceField: "name",
    fields: [],
    schemaVersion: 1,
    schemaFingerprint: "fp-pt-1",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];

function Harness({
  initial = [],
  onChangeSpy,
}: {
  initial?: FieldDefinition[];
  onChangeSpy?: (fields: FieldDefinition[]) => void;
}) {
  const [fields, setFields] = useState<FieldDefinition[]>(initial);
  return (
    <FieldBuilder
      fields={fields}
      onChange={(next) => {
        setFields(next);
        onChangeSpy?.(next);
      }}
      components={MOCK_COMPONENTS}
      postTypes={MOCK_POST_TYPES}
      currentPostTypeSlug="posts"
    />
  );
}

describe("FieldBuilder & FieldEditorDialog", () => {
  it("creates string, select (with per-option instruction), reference (including self-ref), rich_html (allowedComponents), and list (variants) generating valid Core FieldDefinition JSON", async () => {
    const user = userEvent.setup();
    let latest: FieldDefinition[] = [];
    render(<Harness onChangeSpy={(f) => (latest = f)} />);

    // 1. Add a string field with auto-camelCase key
    await user.click(screen.getByRole("button", { name: /Add Field/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Label"), "Article Headline");
    expect(within(dialog).getByLabelText("API Key")).toHaveValue("articleHeadline");
    await user.click(within(dialog).getByRole("tab", { name: /Validation & Options/i }));
    await user.type(within(dialog).getByLabelText("Max Length"), "70");
    await user.click(within(dialog).getByRole("tab", { name: /AI & Advanced/i }));
    await user.type(within(dialog).getByLabelText(/AI Writing Guidelines/i), "Write a crisp headline under 70 chars.");
    await user.click(within(dialog).getByRole("button", { name: /^Add Field$/i }));

    expect(latest).toHaveLength(1);
    expect(latest[0]).toMatchObject({
      key: "articleHeadline",
      label: "Article Headline",
      type: "string",
      instruction: "Write a crisp headline under 70 chars.",
      constraints: { maxLength: 70, lengthUnit: "graphemes", format: "plain" },
    });

    // 2. Add a select field with per-option instruction
    await user.click(screen.getByRole("button", { name: /Add Field/i }));
    const selectDlg = screen.getByRole("dialog");
    await user.click(within(selectDlg).getByRole("button", { name: /^Select\b/i }));
    await user.type(within(selectDlg).getByLabelText("Label"), "Editorial Tone");
    await user.click(within(selectDlg).getByRole("tab", { name: /Validation & Options/i }));
    await user.clear(within(selectDlg).getByLabelText("Option 1 Value"));
    await user.type(within(selectDlg).getByLabelText("Option 1 Value"), "analytical");
    await user.clear(within(selectDlg).getByLabelText("Option 1 Label"));
    await user.type(within(selectDlg).getByLabelText("Option 1 Label"), "Analytical");
    await user.type(
      within(selectDlg).getByLabelText("Option 1 Instruction"),
      "Use for data-backed deep dives.",
    );
    await user.click(within(selectDlg).getByRole("button", { name: /^Add Field$/i }));

    expect(latest).toHaveLength(2);
    expect(latest[1]).toMatchObject({
      key: "editorialTone",
      type: "select",
      constraints: {
        options: [
          {
            value: "analytical",
            label: "Analytical",
            instruction: "Use for data-backed deep dives.",
          },
        ],
      },
    });

    // 3. Add a reference field targeting both "authors" and self ("posts")
    await user.click(screen.getByRole("button", { name: /Add Field/i }));
    const refDlg = screen.getByRole("dialog");
    await user.click(within(refDlg).getByRole("button", { name: /^Reference\b/i }));
    await user.type(within(refDlg).getByLabelText("Label"), "Related Item");
    await user.click(within(refDlg).getByRole("tab", { name: /Validation & Options/i }));
    await user.click(within(refDlg).getByLabelText("Target post type authors"));
    await user.click(within(refDlg).getByLabelText("Target post type posts"));
    await user.click(within(refDlg).getByRole("button", { name: /^Add Field$/i }));

    expect(latest).toHaveLength(3);
    expect(latest[2]).toMatchObject({
      key: "relatedItem",
      type: "reference",
      constraints: {
        targets: ["authors", "posts"],
        integrity: "strong",
      },
    });

    // 4. Add a rich_html field with allowedComponents
    await user.click(screen.getByRole("button", { name: /Add Field/i }));
    const htmlDlg = screen.getByRole("dialog");
    await user.click(within(htmlDlg).getByRole("button", { name: /^Rich HTML\b/i }));
    await user.type(within(htmlDlg).getByLabelText("Label"), "Body");
    await user.click(within(htmlDlg).getByRole("tab", { name: /Validation & Options/i }));
    await user.click(within(htmlDlg).getByLabelText("Allow component Callout Box (callout)"));
    await user.click(within(htmlDlg).getByRole("button", { name: /^Add Field$/i }));

    expect(latest).toHaveLength(4);
    expect(latest[3]).toMatchObject({
      key: "body",
      type: "rich_html",
      constraints: {
        strictness: "strict",
        allowedComponents: ["callout"],
      },
    });

    // 5. Add a list field with typed union variants referencing component "callout"
    await user.click(screen.getByRole("button", { name: /Add Field/i }));
    const listDlg = screen.getByRole("dialog");
    await user.click(within(listDlg).getByRole("button", { name: /^List \/ Repeater\b/i }));
    await user.type(within(listDlg).getByLabelText("Label"), "Sections");
    await user.click(within(listDlg).getByRole("tab", { name: /Validation & Options/i }));
    await user.click(within(listDlg).getByRole("combobox", { name: "List Item Mode" }));
    await user.click(await screen.findByRole("option", { name: /Flexible Sections/i }));
    await user.clear(within(listDlg).getByLabelText("Variant 1 Label"));
    await user.type(within(listDlg).getByLabelText("Variant 1 Label"), "Callout Section");
    await user.clear(within(listDlg).getByLabelText("Variant 1 Type"));
    await user.type(within(listDlg).getByLabelText("Variant 1 Type"), "callout_section");
    await user.type(
      within(listDlg).getByLabelText("Variant 1 Instruction"),
      "Use for highlighted announcement strips.",
    );
    await user.click(within(listDlg).getByRole("button", { name: "Use Component" }));
    await user.click(within(listDlg).getByRole("button", { name: /^Add Field$/i }));

    expect(latest).toHaveLength(5);
    expect(latest[4]).toMatchObject({
      key: "sections",
      type: "list",
      constraints: {
        of: {
          variants: [
            {
              type: "callout_section",
              label: "Callout Section",
              instruction: "Use for highlighted announcement strips.",
              componentRef: "callout",
            },
          ],
        },
      },
    });
  }, 15_000);

  it("reorders fields while preserving immutable fieldId values", async () => {
    const user = userEvent.setup();
    let latest: FieldDefinition[] = [];
    const initial: FieldDefinition[] = [
      {
        fieldId: "uuid-immutable-1",
        key: "title",
        label: "Title",
        type: "string",
        required: true,
        requiredOn: "publish",
        readOnly: false,
        filterable: false,
        sortable: false,
        unique: false,
        localized: false,
        deprecated: false,
      },
      {
        fieldId: "uuid-immutable-2",
        key: "summary",
        label: "Summary",
        type: "text",
        required: false,
        requiredOn: "publish",
        readOnly: false,
        filterable: false,
        sortable: false,
        unique: false,
        localized: false,
        deprecated: false,
      },
    ];

    render(<Harness initial={initial} onChangeSpy={(f) => (latest = f)} />);

    await user.click(screen.getByRole("button", { name: "Move summary up" }));

    expect(latest.map((f) => ({ key: f.key, fieldId: f.fieldId }))).toEqual([
      { key: "summary", fieldId: "uuid-immutable-2" },
      { key: "title", fieldId: "uuid-immutable-1" },
    ]);
  });
});
