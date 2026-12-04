import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it, vi } from "vitest";
import type { Component } from "@/api/types";
import {
  canonicalizeEditorHtml,
  CmsBlockExtension,
  countHtmlWords,
} from "@/components/editor/CmsBlockExtension";
import { RichHtmlEditor } from "@/components/editor/RichHtmlEditor";

const MOCK_COMPONENTS: Component[] = [
  {
    id: "comp-1",
    siteId: "site-1",
    slug: "callout",
    label: "Callout Box",
    instruction: "Highlight key takeaways inline.",
    aiWritable: true,
    fields: [
      {
        fieldId: "f-text",
        key: "text",
        label: "Text",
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
    ],
    schemaVersion: 1,
    schemaFingerprint: "sha256:comp1",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];

describe("CmsBlockExtension & RichHtmlEditor", () => {
  it("parses and serializes canonical <cms-block> markup cleanly", () => {
    const inputHtml = `<p>Intro paragraph</p><cms-block type="callout" data-props='{"text":"Hello"}'></cms-block>`;
    const editor = new Editor({
      extensions: [
        StarterKit,
        CmsBlockExtension.configure({ components: MOCK_COMPONENTS }),
      ],
      content: inputHtml,
    });

    const json = editor.getJSON();
    const blockNode = json.content?.find((n) => n.type === "cmsBlock");
    expect(blockNode).toBeDefined();
    expect(blockNode?.attrs?.type).toBe("callout");
    expect(blockNode?.attrs?.props).toEqual({ text: "Hello" });

    const serialized = canonicalizeEditorHtml(editor.getHTML());
    expect(serialized).toContain(`<cms-block type="callout" data-props='{"text":"Hello"}'></cms-block>`);
    expect(countHtmlWords(serialized)).toBe(2);

    editor.destroy();
  });

  it("renders RichHtmlEditor visual block card, HTML Source mode, and Body Patches mode", async () => {
    const onChange = vi.fn();
    const onBodyPatchesChange = vi.fn();
    const qc = new QueryClient();
    const user = userEvent.setup();

    render(
      <QueryClientProvider client={qc}>
        <RichHtmlEditor
          value={`<p>Hello world</p><cms-block type="callout" data-props='{"text":"Hello"}'></cms-block>`}
          onChange={onChange}
          constraints={{
            disallowH1: true,
            allowChecklists: true,
            allowInlineMedia: true,
            allowedComponents: ["callout"],
            minWords: 1,
            maxWords: 500,
          }}
          components={MOCK_COMPONENTS}
          siteSlug="default"
          postTypeSlug="posts"
          isExistingEntry
          bodyPatches={[]}
          onBodyPatchesChange={onBodyPatchesChange}
          label="Body"
        />
      </QueryClientProvider>,
    );

    // Open Text style dropdown: H1 hidden when disallowH1 is true, H2 present
    await user.click(screen.getByRole("button", { name: "Text style" }));
    expect(screen.queryByRole("menuitem", { name: "Heading 1" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Heading 2" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "Checklist" })).not.toBeInTheDocument();
    expect(screen.getByText(/2 words/i)).toBeInTheDocument();

    // Wait for TipTap node view card to mount
    await waitFor(() => {
      expect(screen.getByText("Callout Box")).toBeInTheDocument();
    });

    // Switch to HTML mode
    await user.click(screen.getByRole("button", { name: /^HTML$/i }));
    const sourceBox = screen.getByRole("textbox", { name: /canonical HTML source/i });
    expect(sourceBox).toHaveValue(
      `<p>Hello world</p><cms-block type="callout" data-props='{"text":"Hello"}'></cms-block>`,
    );

    // Switch to Patch mode and add a patch
    await user.click(screen.getByRole("button", { name: /^Patch$/i }));
    await user.click(screen.getByRole("button", { name: /Add Patch/i }));
    expect(onBodyPatchesChange).toHaveBeenCalledWith([
      { op: "replace_exact", oldHtml: "", newHtml: "" },
    ]);
  });
});
