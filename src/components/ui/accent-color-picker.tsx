"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const CURATED_ACCENT_SWATCHES = [
  { label: "Forest Emerald", hex: "#065F46" },
  { label: "Teal", hex: "#0D9488" },
  { label: "Slate Ink", hex: "#0F172A" },
  { label: "Royal Indigo", hex: "#3730A3" },
  { label: "Cobalt Blue", hex: "#1D4ED8" },
  { label: "Crimson", hex: "#9F1239" },
  { label: "Amber Bronze", hex: "#B45309" },
] as const;

interface AccentColorPickerProps {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (hex: string) => void;
  showPreviewPill?: boolean;
}

function normalizeHexOrKeep(raw: string): string {
  const cleaned = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return cleaned;
}

export function AccentColorPicker({
  id,
  name = "primaryColor",
  value,
  defaultValue = "#065F46",
  onChange,
  showPreviewPill = false,
}: AccentColorPickerProps) {
  const [internalValue, setInternalValue] = useState(
    normalizeHexOrKeep(defaultValue)
  );
  const currentHex = value !== undefined ? value : internalValue;
  const safePickerHex = /^#[0-9a-fA-F]{6}$/.test(currentHex)
    ? currentHex
    : "#065F46";

  function handleColorUpdate(nextRaw: string) {
    const formatted = nextRaw.startsWith("#") ? nextRaw : `#${nextRaw}`;
    const normalized = normalizeHexOrKeep(formatted);
    if (value === undefined) {
      setInternalValue(normalized);
    }
    if (onChange && /^#[0-9a-fA-F]{6}$/.test(normalized)) {
      onChange(normalized);
    }
  }

  return (
    <div className="space-y-2.5">
      <input type="hidden" name={name} value={safePickerHex} />

      <div className="flex flex-wrap items-center gap-2">
        {CURATED_ACCENT_SWATCHES.map((swatch) => {
          const active =
            safePickerHex.toUpperCase() === swatch.hex.toUpperCase();
          return (
            <button
              key={swatch.hex}
              type="button"
              title={swatch.label}
              aria-label={`Select ${swatch.label} (${swatch.hex})`}
              onClick={() => handleColorUpdate(swatch.hex)}
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-md border transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "scale-105 border-foreground ring-2 ring-foreground/20"
                  : "border-border hover:scale-105"
              )}
              style={{ backgroundColor: swatch.hex }}
            >
              {active ? <Check className="h-3.5 w-3.5 text-white" /> : null}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <input
          id={id}
          type="color"
          aria-label="Custom color picker"
          value={safePickerHex}
          onChange={(e) => handleColorUpdate(e.target.value)}
          className="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-input bg-card p-0.5"
        />
        <Input
          type="text"
          aria-label="Accent hex code"
          value={currentHex}
          maxLength={7}
          onChange={(e) => handleColorUpdate(e.target.value)}
          placeholder="#065F46"
          className="h-9 font-mono text-xs uppercase"
        />
        {showPreviewPill ? (
          <span
            className="inline-flex h-9 shrink-0 items-center rounded-md px-3 text-xs font-medium text-white"
            style={{ backgroundColor: safePickerHex }}
          >
            Preview
          </span>
        ) : null}
      </div>
    </div>
  );
}

