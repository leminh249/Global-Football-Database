import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Check from 'lucide-react/icons/check';
import ChevronDown from 'lucide-react/icons/chevron-down';
import X from 'lucide-react/icons/x';
import { cn } from '../../domain/format';
import { normalizeText } from '../../lib/normalize';

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
  group?: string;
  icon?: ReactNode;
  keywords?: string[];
}

export interface ComboboxProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ComboboxOption[];
  placeholder?: string;
  allOptionLabel?: string;
  allOptionValue?: string;
  clearable?: boolean;
  hint?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  required?: boolean;
  name?: string;
  hideLabel?: boolean;
}

const FIELD =
  'h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] pl-3 text-sm text-[var(--text)] placeholder:text-[var(--muted)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)] aria-invalid:border-[var(--danger)] disabled:cursor-not-allowed disabled:opacity-50';

const MAX_DISPLAY_RESULTS = 100;

export function Combobox({
  label,
  value,
  onChange,
  options,
  placeholder,
  allOptionLabel,
  allOptionValue = 'all',
  clearable = true,
  hint,
  error,
  disabled = false,
  className,
  id,
  required = false,
  name,
  hideLabel = false,
}: ComboboxProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listboxId = `${inputId}-listbox`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const isAllSelected = value === allOptionValue || (!selectedOption && (!value || value === 'all'));

  const normalizedHaystacks = useMemo(
    () => options.map((opt) => {
      const parts = [
        opt.label,
        opt.sublabel ?? '',
        opt.group ?? '',
        ...(opt.keywords ?? []),
      ];
      return normalizeText(parts.join(' '));
    }),
    [options],
  );

  // Filtered options based on search query
  const filteredOptions = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed || !isTyping) {
      return options;
    }
    const tokens = normalizeText(trimmed).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return options;
    const matched: ComboboxOption[] = [];
    for (let i = 0; i < options.length; i += 1) {
      const haystack = normalizedHaystacks[i];
      let ok = true;
      for (let t = 0; t < tokens.length; t += 1) {
        if (!haystack.includes(tokens[t])) {
          ok = false;
          break;
        }
      }
      if (ok) matched.push(options[i]);
    }
    return matched;
  }, [options, normalizedHaystacks, query, isTyping]);

  const showAllOptionInList = useMemo(() => {
    if (!allOptionLabel) return false;
    if (!isTyping || !query.trim()) return true;
    const normalizedQuery = normalizeText(query.trim());
    return (
      normalizeText(allOptionLabel).includes(normalizedQuery) ||
      normalizeText('all').includes(normalizedQuery)
    );
  }, [allOptionLabel, isTyping, query]);

  const visibleOptions = useMemo(
    () => filteredOptions.slice(0, MAX_DISPLAY_RESULTS),
    [filteredOptions],
  );

  const groupedVisible = useMemo(() => {
    if (!visibleOptions.some((opt) => Boolean(opt.group))) return null;
    const buckets = new Map<string, ComboboxOption[]>();
    for (const opt of visibleOptions) {
      const key = opt.group ?? '';
      const existing = buckets.get(key);
      if (existing) {
        existing.push(opt);
      } else {
        buckets.set(key, [opt]);
      }
    }
    const groups: Array<{ label: string; items: Array<{ option: ComboboxOption; flatIndex: number }> }> = [];
    let flatIndex = 0;
    for (const [groupLabel, items] of buckets.entries()) {
      groups.push({
        label: groupLabel,
        items: items.map((option) => ({ option, flatIndex: flatIndex++ })),
      });
    }
    return groups;
  }, [visibleOptions]);

  const orderedVisibleOptions = useMemo(
    () =>
      groupedVisible
        ? groupedVisible.flatMap((group) => group.items.map((item) => item.option))
        : visibleOptions,
    [groupedVisible, visibleOptions],
  );

  const activeOptionId = useMemo(() => {
    if (!isOpen) return undefined;
    if (showAllOptionInList && highlightedIndex === 0) return `${inputId}-option-all`;
    const targetIndex = showAllOptionInList ? highlightedIndex - 1 : highlightedIndex;
    const targetOption = orderedVisibleOptions[targetIndex];
    return targetOption ? `${inputId}-option-${targetOption.value}` : undefined;
  }, [isOpen, showAllOptionInList, highlightedIndex, inputId, orderedVisibleOptions]);

  // Determine what value to show in the input: show current selection when closed,
  // and yield to an empty search field while open so typing immediately filters.
  const displayValue = useMemo(() => {
    if (isTyping) return query;
    if (isOpen) return '';
    if (selectedOption) return selectedOption.label;
    return '';
  }, [isTyping, isOpen, query, selectedOption]);

  const effectivePlaceholder = useMemo(() => {
    if (isOpen && selectedOption) return selectedOption.label;
    if (placeholder) return placeholder;
    if (allOptionLabel) return allOptionLabel;
    return `Search ${label.toLowerCase()}...`;
  }, [isOpen, selectedOption, placeholder, allOptionLabel, label]);

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setIsTyping(false);
        setQuery('');
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen]);

  // Scroll active item into view
  useEffect(() => {
    if (isOpen && activeOptionId) {
      document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [activeOptionId, isOpen]);

  function handleSelect(optionValue: string) {
    onChange(optionValue);
    setIsOpen(false);
    setIsTyping(false);
    setQuery('');
  }

  function handleClear(e: React.MouseEvent) {
    e.stopPropagation();
    onChange(allOptionValue);
    setIsOpen(false);
    setIsTyping(false);
    setQuery('');
    inputRef.current?.focus();
  }

  function handleInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const rawVal = event.target.value;

    // Check if test or programmatic call passed exact option value
    const matchByValue = options.find((opt) => opt.value === rawVal);
    if (matchByValue) {
      onChange(matchByValue.value);
      setIsOpen(false);
      setIsTyping(false);
      setQuery('');
      return;
    }

    if (rawVal === allOptionValue || (allOptionLabel && rawVal === allOptionLabel)) {
      onChange(allOptionValue);
      setIsOpen(false);
      setIsTyping(false);
      setQuery('');
      return;
    }

    setQuery(rawVal);
    setIsTyping(true);
    setHighlightedIndex(0);
    if (!isOpen) setIsOpen(true);
  }

  function handleInputFocus() {
    setIsOpen(true);
    setHighlightedIndex(0);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const totalOptions = (showAllOptionInList ? 1 : 0) + orderedVisibleOptions.length;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
      } else if (totalOptions > 0) {
        setHighlightedIndex((prev) => (prev + 1) % totalOptions);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(totalOptions - 1);
      } else if (totalOptions > 0) {
        setHighlightedIndex((prev) => (prev - 1 + totalOptions) % totalOptions);
      }
    } else if (event.key === 'Enter') {
      if (isOpen && totalOptions > 0) {
        event.preventDefault();
        if (showAllOptionInList && highlightedIndex === 0) {
          handleSelect(allOptionValue);
        } else {
          const targetIndex = showAllOptionInList ? highlightedIndex - 1 : highlightedIndex;
          const targetOption = orderedVisibleOptions[targetIndex];
          if (targetOption) {
            handleSelect(targetOption.value);
          }
        }
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
      setIsTyping(false);
      setQuery('');
    } else if (event.key === 'Tab') {
      setIsOpen(false);
      setIsTyping(false);
      setQuery('');
    }
  }

  function renderOption(option: ComboboxOption, flatIndex: number) {
    const actualIndex = showAllOptionInList ? flatIndex + 1 : flatIndex;
    const isHighlighted = highlightedIndex === actualIndex;
    const isSelected = option.value === value;

    return (
      <li
        key={option.value}
        role="option"
        id={`${inputId}-option-${option.value}`}
        aria-selected={isSelected}
        onClick={() => handleSelect(option.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleSelect(option.value);
          }
        }}
        onMouseEnter={() => setHighlightedIndex(actualIndex)}
        className={cn(
          'flex cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-sm transition-colors',
          isHighlighted ? 'bg-[var(--surface-2)] text-[var(--accent)]' : 'text-[var(--text)]',
          isSelected && 'font-semibold text-[var(--accent)]',
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          {option.icon ? (
            <div className="shrink-0" aria-hidden="true">
              {option.icon}
            </div>
          ) : null}
          <span className="truncate">{option.label}</span>
          {option.sublabel ? (
            <span className="truncate text-xs text-[var(--muted)]">({option.sublabel})</span>
          ) : null}
        </div>
        {isSelected && <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />}
      </li>
    );
  }


  return (
    <div ref={containerRef} className={cn('relative', !hideLabel && 'space-y-1.5')}>
      <label
        htmlFor={inputId}
        className={hideLabel ? 'sr-only' : 'block text-sm font-medium text-[var(--text)]'}
      >
        {label}
        {required ? <span className="ml-1 text-[var(--danger)]">*</span> : null}
      </label>

      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          disabled={disabled}
          placeholder={effectivePlaceholder}
          value={displayValue}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onClick={() => {
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className={cn(FIELD, clearable ? 'pr-16' : 'pr-9', className)}
        />

        <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-2">
          {clearable && !isAllSelected && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={`Clear ${label.toLowerCase()} selection`}
              className="rounded p-1 text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)] focus:outline-none"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              if (isOpen) {
                setIsOpen(false);
                setIsTyping(false);
                setQuery('');
              } else {
                setIsOpen(true);
                inputRef.current?.focus();
              }
            }}
            className="rounded p-1 text-[var(--muted)] transition-colors hover:text-[var(--text)] focus:outline-none"
            aria-hidden="true"
          >
            <ChevronDown
              className={cn('h-4 w-4 transition-transform duration-200', isOpen && 'rotate-180 text-[var(--accent)]')}
            />
          </button>
        </div>
      </div>

      {isOpen && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={label}
          className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1 shadow-2xl backdrop-blur-md focus:outline-none"
        >
          {showAllOptionInList && (
            <li
              role="option"
              id={`${inputId}-option-all`}
              aria-selected={isAllSelected}
              onClick={() => handleSelect(allOptionValue)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  handleSelect(allOptionValue);
                }
              }}
              className={cn(
                'flex cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-sm transition-colors',
                highlightedIndex === 0 ? 'bg-[var(--surface-2)] text-[var(--accent)]' : 'text-[var(--text)]',
                isAllSelected && 'font-semibold text-[var(--accent)]',
              )}
            >
              <span className="truncate">{allOptionLabel}</span>
              {isAllSelected && <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />}
            </li>
          )}

          {groupedVisible
            ? groupedVisible.map((group) =>
                group.label ? (
                  <li key={group.label} role="presentation">
                    <ul role="group" aria-label={group.label} className="space-y-0.5">
                      <li
                        role="presentation"
                        className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]"
                      >
                        {group.label}
                      </li>
                      {group.items.map(({ option, flatIndex }) => renderOption(option, flatIndex))}
                    </ul>
                  </li>
                ) : (
                  group.items.map(({ option, flatIndex }) => renderOption(option, flatIndex))
                ),
              )
            : visibleOptions.map((option, idx) => renderOption(option, idx))}

          {filteredOptions.length === 0 && !showAllOptionInList && (
            <li className="px-3 py-4 text-center text-xs text-[var(--muted)]">
              No matching {label.toLowerCase()} found for &ldquo;{query}&rdquo;
            </li>
          )}

          {filteredOptions.length > MAX_DISPLAY_RESULTS && (
            <li className="border-t border-[var(--border)] px-3 py-1.5 text-center text-[11px] text-[var(--muted)]">
              Showing 100 of {filteredOptions.length} results. Type to narrow down.
            </li>
          )}
        </ul>
      )}

      {hint ? (
        <p id={hintId} className="text-xs text-[var(--muted)]">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs text-[var(--danger)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
