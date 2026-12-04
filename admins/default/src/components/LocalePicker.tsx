import { useState } from "react";
import { Command as CommandPrimitive } from "cmdk";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { COMMON_LOCALES, canonicalLocale, localeName } from "@/lib/locales";

const PRESET_CODES = new Set(COMMON_LOCALES.map((l) => l.code.toLowerCase()));

/**
 * "Add language" combobox: searchable common locales (already-added ones hidden), plus an
 * "Add custom locale" option for any other valid BCP-47 code typed into the search.
 */
export function AddLocaleCombobox({
  existing,
  onAdd,
  disabled,
}: {
  existing: string[];
  onAdd: (code: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const added = new Set(existing.map((c) => c.toLowerCase()));
  const suggestions = COMMON_LOCALES.filter((l) => !added.has(l.code.toLowerCase()));
  const canonical = canonicalLocale(query);
  const alreadyAdded = canonical ? added.has(canonical.toLowerCase()) : false;
  const customCode = canonical && !alreadyAdded && !PRESET_CODES.has(canonical.toLowerCase()) ? canonical : null;
  const customName = customCode ? localeName(customCode) : "";

  const add = (code: string) => {
    onAdd(code);
    setQuery("");
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled}>
          <Plus />
          Add language
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(320px,calc(100vw-2rem))] p-0">
        <Command label="Search languages or type a locale code">
          <div className="flex items-center gap-2 border-b border-border px-3" cmdk-input-wrapper="">
            <Search className="size-4 shrink-0 text-faint" aria-hidden="true" />
            <CommandPrimitive.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="Search or type a code, e.g. sw, de-AT"
              className="flex h-10 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-faint focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0"
            />
          </div>
          <CommandList className="max-h-72">
            <CommandEmpty className="px-3 py-6 text-xs">
              {alreadyAdded && canonical ? (
                <>
                  <span className="font-mono">{canonical}</span> is already added.
                </>
              ) : (
                "No match. Type a valid locale code such as sw or de-AT."
              )}
            </CommandEmpty>
            {customCode ? (
              <CommandGroup forceMount>
                <CommandItem forceMount value={`${customCode} ${customName}`} onSelect={() => add(customCode)}>
                  <Plus />
                  <span className="truncate">
                    Add custom locale “<span className="font-mono">{customCode}</span>”
                  </span>
                  {customName ? <span className="ml-auto shrink-0 text-xs text-faint">{customName}</span> : null}
                </CommandItem>
              </CommandGroup>
            ) : null}
            {suggestions.length > 0 ? (
              <CommandGroup heading="Common languages">
                {suggestions.map((l) => (
                  <CommandItem key={l.code} value={`${l.code} ${l.name}`} onSelect={() => add(l.code)}>
                    <span className="truncate">{l.name}</span>
                    <span className="ml-auto shrink-0 font-mono text-xs text-faint">{l.code}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Chip content for an enabled locale: readable name with the code beside it. */
export function LocaleChipLabel({ code }: { code: string }) {
  const name = localeName(code);
  return (
    <>
      {name ? <span>{name}</span> : null}
      <span className={name ? "font-mono text-faint" : "font-mono"}>{code}</span>
    </>
  );
}
