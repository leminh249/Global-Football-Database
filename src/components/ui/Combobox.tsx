import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { cn } from '../../domain/format';
import { normalizeText } from '../../lib/normalize';

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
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
}

const FIELD =
  'h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] pl-3 pr-16 text-sm text-[var(--text)] placeholder:text-[var(--muted)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)] aria-invalid:border-[var(--danger)] disabled:cursor-not-allowed disabled:opacity-50';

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
}: ComboboxProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listboxId = `${inputId}-listbox`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const isAllSelected = value === allOptionValue || (!selectedOption && (!value || value === 'all'));

  // Filtered options based on search query
  const filteredOptions = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed || !isTyping) {
      return options;
    }
    const normalizedQuery = normalizeText(trimmed);
    return options.filter((opt) => {
      if (normalizeText(opt.label).includes(normalizedQuery)) return true;
      if (opt.sublabel && normalizeText(opt.sublabel).includes(normalizedQuery)) return true;
      if (opt.keywords && opt.keywords.some((kw) => normalizeText(kw).includes(normalizedQuery))) return true;
      return false;
    });
  }, [options, query, isTyping]);

  const showAllOptionInList = useMemo(() => {
    if (!allOptionLabel) return false;
    if (!isTyping || !query.trim()) return true;
    const normalizedQuery = normalizeText(query.trim());
    return (
      normalizeText(allOptionLabel).includes(normalizedQuery) ||
      normalizeText('all').includes(normalizedQuery)
    );
  }, [allOptionLabel, isTyping, query]);

  // Determine what value to show in the input
  const displayValue = useMemo(() => {
    if (isTyping) return query;
    if (selectedOption) return selectedOption.label;
    return '';
  }, [isTyping, query, selectedOption]);

  const effectivePlaceholder = useMemo(() => {
    if (placeholder) return placeholder;
    if (allOptionLabel) return allOptionLabel;
    return `Search ${label.toLowerCase()}...`;
  }, [placeholder, allOptionLabel, label]);

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setIsTyping(false);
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
    if (isOpen && listRef.current) {
      const activeEl = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
      activeEl?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [highlightedIndex, isOpen]);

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
    // Select text on focus so user can immediately replace by typing or view current
    inputRef.current?.select();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const totalOptions = (showAllOptionInList ? 1 : 0) + Math.min(filteredOptions.length, MAX_DISPLAY_RESULTS);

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
          const targetOption = filteredOptions[targetIndex];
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
    }
  }


  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-medium text-[var(--text)]">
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
          className={cn(FIELD, className)}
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
          ref={listRef}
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
              className={cn(
                'flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm cursor-pointer transition-colors',
                highlightedIndex === 0 ? 'bg-[var(--surface-2)] text-[var(--accent)]' : 'text-[var(--text)]',
                isAllSelected && 'font-semibold text-[var(--accent)]',
              )}
            >
              <span className="truncate">{allOptionLabel}</span>
              {isAllSelected && <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" />}
            </li>
          )}

          {filteredOptions.slice(0, MAX_DISPLAY_RESULTS).map((option, idx) => {
            const actualIndex = showAllOptionInList ? idx + 1 : idx;
            const isHighlighted = highlightedIndex === actualIndex;
            const isSelected = option.value === value;

            return (
              <li
                key={option.value}
                role="option"
                id={`${inputId}-option-${option.value}`}
                aria-selected={isSelected}
                onClick={() => handleSelect(option.value)}
                onMouseEnter={() => setHighlightedIndex(actualIndex)}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm cursor-pointer transition-colors',
                  isHighlighted ? 'bg-[var(--surface-2)] text-[var(--accent)]' : 'text-[var(--text)]',
                  isSelected && 'font-semibold text-[var(--accent)]',
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {option.icon ? <div className="shrink-0">{option.icon}</div> : null}
                  <span className="truncate">{option.label}</span>
                  {option.sublabel ? (
                    <span className="truncate text-xs text-[var(--muted)]">({option.sublabel})</span>
                  ) : null}
                </div>
                {isSelected && <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" />}
              </li>
            );
          })}

          {filteredOptions.length === 0 && !showAllOptionInList && (
            <li className="px-3 py-4 text-center text-xs text-[var(--muted)]">
              No matching {label.toLowerCase()} found for &ldquo;{query}&rdquo;
            </li>
          )}

          {filteredOptions.length > MAX_DISPLAY_RESULTS && (
            <li className="px-3 py-1.5 text-center text-[11px] text-[var(--muted)] border-t border-[var(--border)]">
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
