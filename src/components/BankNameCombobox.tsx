import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { INDIAN_REGISTERED_BANK_GROUPS } from '../lib/indianBanks';

interface BankOption {
  name: string;
  category: string;
  keywords: string;
}

const BANK_ABBREVIATIONS: Record<string, string> = {
  'State Bank of India': 'sbi',
  'Punjab National Bank': 'pnb',
  'Bank of Baroda': 'bob',
  'Bank of India': 'boi',
  'Bank of Maharashtra': 'bom mahabank',
  'Central Bank of India': 'cbi',
  'Indian Overseas Bank': 'iob',
  'Punjab & Sind Bank': 'psb',
  'Union Bank of India': 'ubi',
  'City Union Bank': 'cub',
  'Jammu & Kashmir Bank': 'jk j&k',
  'Karur Vysya Bank': 'kvb',
  'Tamilnad Mercantile Bank': 'tmb',
  'IDFC FIRST Bank': 'idfc',
  'AU Small Finance Bank': 'au sfb',
  'India Post Payments Bank': 'ippb',
  'Standard Chartered Bank': 'scb',
  'Kotak Mahindra Bank': 'kotak',
  'DBS Bank India': 'dbs digibank',
  'HSBC Bank India': 'hsbc',
  'J.P. Morgan Chase Bank': 'jpmorgan jpm chase',
  'SVC Co-operative Bank (Shamrao Vithal)': 'svc shamrao vithal',
};

const SHORT_CATEGORY: Record<string, string> = {
  'Public Sector Banks (12)': 'Public Sector',
  'Private Sector Banks (21)': 'Private Sector',
  'Small Finance Banks': 'Small Finance',
  'Payments Banks': 'Payments Bank',
  'Foreign Banks Operating in India': 'Foreign Bank',
  'Regional Rural Banks (RRBs)': 'Regional Rural',
  'Scheduled Co-operative & Local Area Banks': 'Co-op / Local',
};

const ALL_BANK_OPTIONS: BankOption[] = INDIAN_REGISTERED_BANK_GROUPS.flatMap(
  (group) =>
    group.banks.map((name) => ({
      name,
      category: SHORT_CATEGORY[group.category] ?? group.category,
      keywords: `${name} ${BANK_ABBREVIATIONS[name] ?? ''} ${group.category}`.toLowerCase(),
    }))
);

interface BankNameComboboxProps {
  value: string;
  onChange: (bankName: string) => void;
  placeholder?: string;
  inputClassName?: string;
}

export const BankNameCombobox: React.FC<BankNameComboboxProps> = ({
  value,
  onChange,
  placeholder = 'Type bank name (e.g. HDFC, SBI, ICICI)...',
  inputClassName = 'bg-white',
}) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const suggestions = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return ALL_BANK_OPTIONS;

    const terms = q.split(/\s+/).filter(Boolean);
    const matched = ALL_BANK_OPTIONS.filter((opt) =>
      terms.every((t) => opt.keywords.includes(t))
    );

    // Prioritize prefix / acronym matches first
    return matched.sort((a, b) => {
      const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      const aExactAlias = (BANK_ABBREVIATIONS[a.name] ?? '')
        .split(' ')
        .includes(q)
        ? 0
        : 1;
      const bExactAlias = (BANK_ABBREVIATIONS[b.name] ?? '')
        .split(' ')
        .includes(q)
        ? 0
        : 1;
      return aExactAlias - bExactAlias;
    });
  }, [value]);

  useEffect(() => {
    setActiveIndex(0);
  }, [value]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.children[activeIndex] as
      | HTMLElement
      | undefined;
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  const handleSelect = (bankName: string) => {
    onChange(bankName);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        suggestions.length > 0 ? (prev + 1) % suggestions.length : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        suggestions.length > 0
          ? (prev - 1 + suggestions.length) % suggestions.length
          : 0
      );
    } else if (e.key === 'Enter') {
      if (suggestions.length > 0 && suggestions[activeIndex]) {
        e.preventDefault();
        handleSelect(suggestions[activeIndex].name);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          aria-expanded={open}
          aria-autocomplete="list"
          role="combobox"
          className={`w-full pl-3 pr-12 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 ${inputClassName}`}
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {value && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Clear bank name"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange('');
                setOpen(true);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle bank suggestions"
            onMouseDown={(e) => {
              e.preventDefault();
              setOpen((prev) => !prev);
            }}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${
                open ? 'rotate-180 text-teal-600' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
          {suggestions.length === 0 ? (
            <div className="px-3 py-2.5 text-[11px] text-slate-500">
              No matching RBI-registered bank found. You can continue typing a
              custom bank name.
            </div>
          ) : (
            <ul
              ref={listRef}
              role="listbox"
              className="max-h-44 overflow-y-auto divide-y divide-slate-100"
            >
              {suggestions.map((opt, idx) => {
                const isSelected =
                  opt.name.toLowerCase() === value.trim().toLowerCase();
                const isHighlighted = idx === activeIndex;
                return (
                  <li
                    key={opt.name}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(opt.name);
                    }}
                    className={`px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer ${
                      isHighlighted
                        ? 'bg-teal-50 text-teal-900'
                        : 'bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <span className="font-medium truncate flex items-center gap-1.5">
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                      )}
                      <span className="truncate">{opt.name}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {opt.category}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
