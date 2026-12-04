import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { FieldDefinition, ValidationIssue } from "@/api/types";
import { DynamicFieldRenderer } from "@/components/editor/DynamicFieldRenderer";

function baseField(partial: Partial<FieldDefinition> & { key: string; label: string; type: FieldDefinition["type"] }): FieldDefinition {
  return {
    fieldId: `fid-${partial.key}`,
    required: false,
    requiredOn: "publish",
    readOnly: false,
    filterable: false,
    sortable: false,
    unique: false,
    localized: false,
    deprecated: false,
    ...partial,
  };
}

describe("DynamicFieldRenderer", () => {
  it("renders multiple field types, auto-generates slug, toggles clearFields, and displays inline validation issues", async () => {
    const qc = new QueryClient();
    const onToggleClearField = vi.fn();
    const user = userEvent.setup();

    const titleField = baseField({
      key: "title",
      label: "Title",
      type: "string",
      required: true,
      requiredOn: "draft",
      instruction: "Keep headlines concise.",
      constraints: { maxLength: 80 },
    });

    const slugField = baseField({
      key: "slug",
      label: "Slug",
      type: "slug",
      required: true,
      unique: true,
    });

    const countField = baseField({
      key: "rating",
      label: "Rating",
      type: "number",
      constraints: { integer: true, min: 1, max: 5 },
    });

    const featuredField = baseField({
      key: "featured",
      label: "Featured",
      type: "boolean",
    });

    const jsonField = baseField({
      key: "meta",
      label: "Meta JSON",
      type: "json",
    });

    const issues: ValidationIssue[] = [
      {
        field: "title",
        label: "Title",
        code: "min_length",
        message: "Title must be at least 5 characters",
        instruction: "Write a clear headline.",
      },
    ];

    function Harness() {
      const [data, setData] = useState<Record<string, unknown>>({
        title: "Hello World Post",
        slug: "",
        rating: 4,
        featured: false,
        meta: { ok: true },
      });
      const [cleared, setCleared] = useState<string[]>([]);

      const toggleClear = (k: string) => {
        onToggleClearField(k);
        setCleared((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
      };

      const fields = [titleField, slugField, countField, featuredField, jsonField];
      return (
        <QueryClientProvider client={qc}>
          <div className="space-y-4">
            {fields.map((f) => (
              <DynamicFieldRenderer
                key={f.key}
                field={f}
                fieldPath={f.key}
                value={data[f.key]}
                onChange={(val) => setData((prev) => ({ ...prev, [f.key]: val }))}
                components={[]}
                siteSlug="default"
                postTypeSlug="posts"
                issues={issues}
                formData={data}
                slugSourceField="title"
                isTopLevel
                isExistingEntry
                isCleared={cleared.includes(f.key)}
                onToggleClearField={toggleClear}
              />
            ))}
          </div>
        </QueryClientProvider>
      );
    }

    render(<Harness />);

    // Inline error + instruction displayed on title field
    expect(screen.getByText("Title must be at least 5 characters.")).toBeInTheDocument();
    expect(screen.getByText("Write a clear headline.")).toBeInTheDocument();

    // Auto-generate slug from title
    await user.click(screen.getByRole("button", { name: /Auto-generate/i }));
    expect(screen.getByLabelText(/Slug/i)).toHaveValue("hello-world-post");

    // Toggle boolean switch
    const featuredSwitch = screen.getByRole("switch", { name: /Featured/i });
    expect(featuredSwitch).toHaveAttribute("aria-checked", "false");
    await user.click(featuredSwitch);
    expect(featuredSwitch).toHaveAttribute("aria-checked", "true");

    // Valid JSON indicator shown
    expect(screen.getByText("Valid JSON")).toBeInTheDocument();

    // Click subtle Clear button on optional Rating field -> toggles clearFields and shows Undo pill
    const clearRatingBtn = screen.getByRole("button", { name: /^Clear Rating$/i });
    await user.click(clearRatingBtn);
    expect(onToggleClearField).toHaveBeenCalledWith("rating");
    expect(screen.getByText(/Will be cleared on save/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Undo$/i })).toBeInTheDocument();
  });
});
