"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Loader2, MapPin, X } from "lucide-react";
import {
  resolveAddressSuggestion,
  searchAddresses,
  type AddressSuggestion,
  type SelectedAddress,
} from "@/lib/address-search";

interface AddressAutocompleteProps {
  label: string;
  placeholder: string;
  required?: boolean;
  value: SelectedAddress | null;
  onChange: (address: SelectedAddress | null) => void;
  presets?: SelectedAddress[];
}

export function AddressAutocomplete({
  label,
  placeholder,
  required = false,
  value,
  onChange,
  presets = [],
}: AddressAutocompleteProps) {
  const inputId = useId();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectSeqRef = useRef(0);

  // Null draft means display the controlled `value?.address ?? ""`.
  const [draftText, setDraftText] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<{
    query: string;
    items: AddressSuggestion[];
    error: boolean;
  }>({ query: "", items: [], error: false });
  const [isOpen, setIsOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const inputText = draftText ?? value?.address ?? "";
  const trimmedQuery = inputText.trim();
  const shouldSearch =
    !isResolving &&
    draftText !== null &&
    trimmedQuery.length >= 3 &&
    trimmedQuery !== value?.address;

  const suggestions =
    shouldSearch && searchResult.query === trimmedQuery ? searchResult.items : [];
  const hasEmptySearchResult =
    shouldSearch && !isSearching && searchResult.query === trimmedQuery && searchResult.items.length === 0;
  const showDropdown = isOpen && (suggestions.length > 0 || hasEmptySearchResult);
  const showBusySpinner = (shouldSearch && isSearching) || isResolving;

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!shouldSearch) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await searchAddresses(trimmedQuery, controller.signal);
        if (!controller.signal.aborted) {
          setSearchResult({ query: trimmedQuery, items: results, error: false });
          setHighlightedIndex(results.length > 0 ? 0 : -1);
          setIsOpen(true);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSearchResult({ query: trimmedQuery, items: [], error: true });
          setHighlightedIndex(-1);
          setIsOpen(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [shouldSearch, trimmedQuery]);

  async function handleSelect(suggestion: AddressSuggestion) {
    const seq = ++selectSeqRef.current;
    setIsOpen(false);
    setResolveError(null);
    setIsResolving(true);
    setDraftText(suggestion.fullAddress);

    try {
      const resolved = await resolveAddressSuggestion(suggestion);
      if (selectSeqRef.current !== seq) return;

      if (resolved) {
        setDraftText(null);
        onChange(resolved);
      } else {
        setResolveError("Could not resolve coordinates for this address. Try another result.");
      }
    } catch {
      if (selectSeqRef.current === seq) {
        setResolveError("Failed to resolve address coordinates.");
      }
    } finally {
      if (selectSeqRef.current === seq) {
        setIsResolving(false);
      }
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!isOpen || suggestions.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === "Enter" && highlightedIndex >= 0) {
      e.preventDefault();
      void handleSelect(suggestions[highlightedIndex]);
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  }

  function handleClear() {
    selectSeqRef.current += 1;
    setIsResolving(false);
    setIsSearching(false);
    setResolveError(null);
    setDraftText(null);
    setSearchResult({ query: "", items: [], error: false });
    setIsOpen(false);
    onChange(null);
  }

  const activeOptionId =
    showDropdown && highlightedIndex >= 0 && highlightedIndex < suggestions.length
      ? `${listboxId}-opt-${highlightedIndex}`
      : undefined;

  return (
    <div ref={containerRef} className="relative">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-zinc-500"
        >
          <MapPin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          {label}
        </label>

        {presets.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {presets.map((preset) => (
              <button
                key={preset.address}
                type="button"
                onClick={() => {
                  selectSeqRef.current += 1;
                  setIsResolving(false);
                  setResolveError(null);
                  setDraftText(null);
                  setIsOpen(false);
                  onChange(preset);
                }}
                className="btn-press rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
              >
                {preset.address.split(",")[0]}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="relative">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          autoComplete="off"
          required={required}
          value={inputText}
          onChange={(e) => {
            const next = e.target.value;
            selectSeqRef.current += 1;
            setIsResolving(false);
            setResolveError(null);
            setDraftText(next);
            if (value && next !== value.address) {
              onChange(null);
            }
          }}
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full rounded-lg border border-zinc-300 bg-white py-2.5 pl-3 pr-16 text-sm text-zinc-950 outline-none transition-colors duration-150 placeholder:text-zinc-400 focus:border-zinc-900"
        />

        <div className="absolute inset-y-0 right-2 flex items-center gap-1">
          {showBusySpinner && (
            <Loader2
              className="h-4 w-4 animate-spin text-zinc-400"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          {!showBusySpinner && value && (
            <span
              className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"
              title="Address confirmed"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
            </span>
          )}
          {inputText.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={`Clear ${label}`}
              className="btn-press flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>

      {resolveError && (
        <p role="alert" className="mt-1 text-[11px] font-medium text-rose-600">
          {resolveError}
        </p>
      )}

      {showDropdown && (
        <ul
          id={listboxId}
          role="listbox"
          className="surface-card enter-surface scroll-contain absolute z-30 mt-1.5 max-h-64 w-full origin-top overflow-y-auto rounded-xl p-1"
        >
          {suggestions.length === 0 ? (
            <li className="px-3 py-2.5 text-xs text-zinc-500">
              {searchResult.error
                ? "Address search unavailable. Please try again."
                : "No matching addresses found."}
            </li>
          ) : (
            suggestions.map((suggestion, index) => {
              const active = index === highlightedIndex;
              return (
                <li
                  key={suggestion.id}
                  id={`${listboxId}-opt-${index}`}
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void handleSelect(suggestion);
                  }}
                  className={`flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors duration-100 ${
                    active ? "bg-zinc-100 text-zinc-950" : "text-zinc-700"
                  }`}
                >
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-zinc-900">
                      {suggestion.primaryText}
                    </p>
                    {suggestion.secondaryText && (
                      <p className="truncate text-xs text-zinc-500">
                        {suggestion.secondaryText}
                      </p>
                    )}
                  </div>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
