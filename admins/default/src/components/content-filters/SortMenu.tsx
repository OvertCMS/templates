import { ArrowUpDown } from "lucide-react";
import type { FieldDefinition } from "@/api/types";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const DEFAULT_SORT = "-updatedAt";

const BUILTIN_SORTS: Array<{ value: string; label: string }> = [
  { value: "-updatedAt", label: "Recently updated" },
  { value: "updatedAt", label: "Oldest updated" },
  { value: "-createdAt", label: "Newest created" },
  { value: "createdAt", label: "Oldest created" },
  { value: "-publishedAt", label: "Recently published" },
  { value: "slug", label: "Slug (A → Z)" },
  { value: "-slug", label: "Slug (Z → A)" },
];

export function getSortLabel(sort: string, sortableFields: FieldDefinition[]): string {
  const builtin = BUILTIN_SORTS.find((s) => s.value === sort);
  if (builtin) return builtin.label;
  const desc = sort.startsWith("-");
  const key = desc ? sort.slice(1) : sort;
  const field = sortableFields.find((f) => f.key === key);
  return `${field?.label || key} (${desc ? "Z → A" : "A → Z"})`;
}

/** Compact sort control for the list toolbar. */
export function SortMenu({
  sort,
  onSortChange,
  sortableFields,
}: {
  sort: string;
  onSortChange: (sort: string) => void;
  sortableFields: FieldDefinition[];
}) {
  const nonDefault = sort !== DEFAULT_SORT;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" aria-label="Sort entries" className="max-w-full">
          <ArrowUpDown />
          <span className="truncate">{nonDefault ? getSortLabel(sort, sortableFields) : "Sort"}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-56 overflow-y-auto">
        <DropdownMenuLabel>Sort by</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sort} onValueChange={onSortChange}>
          {BUILTIN_SORTS.map((s) => (
            <DropdownMenuRadioItem key={s.value} value={s.value}>
              {s.label}
            </DropdownMenuRadioItem>
          ))}
          {sortableFields.length > 0 ? <DropdownMenuSeparator /> : null}
          {sortableFields.map((f) => (
            <DropdownMenuRadioItem key={`asc-${f.key}`} value={f.key}>
              {f.label || f.key} (A → Z)
            </DropdownMenuRadioItem>
          ))}
          {sortableFields.map((f) => (
            <DropdownMenuRadioItem key={`desc-${f.key}`} value={`-${f.key}`}>
              {f.label || f.key} (Z → A)
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
