"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type SearchableSelectOption = {
  value: string;
  label: string;
  keywords?: string;
  disabled?: boolean;
};

type SearchableSelectProps = {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  ariaLabel?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
};

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Seleccionar...",
  searchPlaceholder = "Buscar...",
  emptyMessage = "Sin resultados",
  ariaLabel,
  disabled = false,
  required = false,
  className = "",
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 210,
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const text = `${opt.label} ${opt.keywords ?? ""}`.toLowerCase();
      return text.includes(q);
    });
  }, [options, query]);

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setCoords({
        top: rect.bottom + 6,
        left: rect.left,
        width: Math.max(rect.width, 210),
      });
    }

    updatePosition();
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);

    function handleOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    function handleScroll(event: Event) {
      if (dropdownRef.current && dropdownRef.current.contains(event.target as Node)) {
        return;
      }
      updatePosition();
    }

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", handleScroll, true);
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", handleScroll, true);
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  function handleSelect(nextValue: string) {
    onChange(nextValue);
    setOpen(false);
    setQuery("");
  }

  return (
    <div
      className={`searchable-select${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}${className ? ` ${className}` : ""}`}
      ref={containerRef}
    >
      {required && (
        <input
          aria-hidden="true"
          className="searchable-select-native-required"
          onChange={() => {}}
          required
          tabIndex={-1}
          value={value}
        />
      )}
      <button
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        className="searchable-select-trigger"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => {
            if (!prev) setQuery("");
            return !prev;
          });
        }}
        ref={triggerRef}
        type="button"
      >
        <span className={`searchable-select-value${!selectedOption ? " is-placeholder" : ""}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown aria-hidden="true" className="searchable-select-arrow" size={15} />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="searchable-select-dropdown"
            ref={dropdownRef}
            role="presentation"
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
          >
            <div className="searchable-select-search">
              <Search aria-hidden="true" size={14} />
              <input
                aria-label={searchPlaceholder}
                onChange={(event) => setQuery(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && filteredOptions.length > 0 && !filteredOptions[0].disabled) {
                    event.preventDefault();
                    handleSelect(filteredOptions[0].value);
                  }
                }}
                placeholder={searchPlaceholder}
                ref={searchInputRef}
                type="text"
                value={query}
              />
            </div>
            <div className="searchable-select-list" role="listbox">
              {filteredOptions.length === 0 ? (
                <div className="searchable-select-empty">{emptyMessage}</div>
              ) : (
                filteredOptions.map((option) => {
                  const isSelected = option.value === value;
                  return (
                    <button
                      aria-selected={isSelected}
                      className={`searchable-select-option${isSelected ? " is-selected" : ""}`}
                      disabled={option.disabled}
                      key={`${option.value}-${option.label}`}
                      onClick={() => handleSelect(option.value)}
                      role="option"
                      type="button"
                    >
                      <span>{option.label}</span>
                      {isSelected && <Check aria-hidden="true" size={14} />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
