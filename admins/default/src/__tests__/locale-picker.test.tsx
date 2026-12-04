import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AddLocaleCombobox } from "@/components/LocalePicker";
import { canonicalLocale, localeLabel } from "@/lib/locales";

describe("locale helpers", () => {
  it("canonicalises BCP-47 codes and labels them readably", () => {
    expect(canonicalLocale(" de-at ")).toBe("de-AT");
    expect(canonicalLocale("EN")).toBe("en");
    expect(canonicalLocale("en_US")).toBeNull();
    expect(canonicalLocale("")).toBeNull();
    expect(localeLabel("en")).toBe("English (en)");
    expect(localeLabel("pt-BR")).toBe("Portuguese, Brazil (pt-BR)");
    expect(localeLabel("sw")).toBe("Swahili (sw)");
    expect(localeLabel("de-AT")).toBe("German, Austria (de-AT)");
  });
});

describe("AddLocaleCombobox", () => {
  it("hides added locales, adds presets, and offers custom codes only when valid", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<AddLocaleCombobox existing={["en", "fr"]} onAdd={onAdd} />);

    await user.click(screen.getByRole("button", { name: "Add language" }));
    const search = await screen.findByRole("combobox", { name: "Search languages or type a locale code" });
    expect(screen.getByRole("option", { name: /Spanish\s*es/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^English\s*en$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^French\s*fr$/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("option", { name: /Portuguese, Brazil\s*pt-BR/ }));
    expect(onAdd).toHaveBeenLastCalledWith("pt-BR");

    // A valid code outside the presets gets an "Add custom locale" option, canonicalised.
    await user.type(search, "de-at");
    const custom = await screen.findByRole("option", { name: /Add custom locale “\s*de-AT\s*”/ });
    await user.click(custom);
    expect(onAdd).toHaveBeenLastCalledWith("de-AT");

    await user.clear(search);
    await user.type(search, "sw");
    await user.keyboard("{Enter}");
    expect(onAdd).toHaveBeenLastCalledWith("sw");

    // Invalid tags never get a custom option; already-added codes are explained.
    await user.clear(search);
    await user.type(search, "en_US");
    expect(screen.queryByRole("option", { name: /Add custom locale/ })).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "fr");
    expect(screen.queryByRole("option", { name: /Add custom locale/ })).not.toBeInTheDocument();
  });
});
