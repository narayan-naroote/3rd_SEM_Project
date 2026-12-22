import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Search, Store, Tag } from 'lucide-react';
import { getShopStatusSummary } from '../utils/timeIst';
import type { Business, ShopId } from '../types/marketplace';

export interface ShopSuggestion {
  id: ShopId;
  name: string;
  category: string;
  area: string;
  open_time: string;
  close_time: string;
  weekly_hours?: Business['weekly_hours'];
}

type FlatSuggestion =
  | { kind: 'category'; label: string; category: string }
  | { kind: 'shop'; shop: ShopSuggestion };

interface SearchAutocompleteProps {
  value: string;
  shops?: Business[];
  nowTick?: Date;
  onChange: (value: string) => void;
  onSubmitSearch: (query: string) => void;
  onSelectCategory: (category: string) => void;
  onSelectShop: (shopId: ShopId) => void;
  placeholder?: string;
  showSearchButton?: boolean;
  inputClassName?: string;
  containerClassName?: string;
}

/**
 * Google / YouTube-style live search autocomplete component:
 * - Debounces 200ms before matching against the persistent shop list (localStorage + backend synced)
 * - Groups matching Categories/Services and matching Shops with live IST Open/Closed indicator
 * - Supports ArrowUp, ArrowDown, Enter, Escape, and outside-click dismissal
 */
export function SearchAutocomplete({
  value,
  shops = [],
  nowTick,
  onChange,
  onSubmitSearch,
  onSelectCategory,
  onSelectShop,
  placeholder = 'Search services or shops...',
  showSearchButton = false,
  inputClassName = '',
  containerClassName = '',
}: SearchAutocompleteProps) {
  const [suggestedCategories, setSuggestedCategories] = useState<string[]>([]);
  const [suggestedShops, setSuggestedShops] = useState<ShopSuggestion[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setHighlightedIndex(-1);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Debounced (200ms) live suggestion matching across persistent shops
  useEffect(() => {
    const trimmed = value.trim().toLowerCase();
    if (trimmed.length === 0) {
      setSuggestedCategories([]);
      setSuggestedShops([]);
      setIsOpen(false);
      setHighlightedIndex(-1);
      return;
    }

    const timer = window.setTimeout(() => {
      const catSet = new Set<string>();
      for (const s of shops) {
        if (s.category.toLowerCase().includes(trimmed)) {
          catSet.add(s.category);
        }
      }
      const nextCategories = Array.from(catSet).sort().slice(0, 4);

      const nextShops = shops
        .filter((s) =>
          [s.name, s.category, s.description, s.area].some((field) =>
            field.toLowerCase().includes(trimmed)
          )
        )
        .sort((a, b) => {
          const aScore = a.name.toLowerCase().startsWith(trimmed)
            ? 0
            : a.category.toLowerCase().startsWith(trimmed)
              ? 1
              : 2;
          const bScore = b.name.toLowerCase().startsWith(trimmed)
            ? 0
            : b.category.toLowerCase().startsWith(trimmed)
              ? 1
              : 2;
          if (aScore !== bScore) return aScore - bScore;
          return a.name.localeCompare(b.name);
        })
        .slice(0, 8)
        .map((s) => ({
          id: s.id,
          name: s.name,
          category: s.category,
          area: s.area,
          open_time: s.open_time,
          close_time: s.close_time,
          weekly_hours: s.weekly_hours,
        }));

      setSuggestedCategories(nextCategories);
      setSuggestedShops(nextShops);
      setIsOpen(nextCategories.length > 0 || nextShops.length > 0);
      setHighlightedIndex(-1);
    }, 200);

    return () => window.clearTimeout(timer);
  }, [value, shops]);

  const flatSuggestions: FlatSuggestion[] = [
    ...suggestedCategories.map((cat) => ({
      kind: 'category' as const,
      label: `${cat} (Service)`,
      category: cat,
    })),
    ...suggestedShops.map((shop) => ({
      kind: 'shop' as const,
      shop,
    })),
  ];

  function handleSelectSuggestion(item: FlatSuggestion) {
    setIsOpen(false);
    setHighlightedIndex(-1);
    if (item.kind === 'category') {
      onSelectCategory(item.category);
    } else {
      onSelectShop(item.shop.id);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setIsOpen(false);
      setHighlightedIndex(-1);
      return;
    }

    if (event.key === 'ArrowDown') {
      if (!isOpen && flatSuggestions.length > 0) {
        setIsOpen(true);
        setHighlightedIndex(0);
        event.preventDefault();
        return;
      }
      if (flatSuggestions.length > 0) {
        event.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % flatSuggestions.length);
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      if (isOpen && flatSuggestions.length > 0) {
        event.preventDefault();
        setHighlightedIndex((prev) => (prev <= 0 ? flatSuggestions.length - 1 : prev - 1));
      }
      return;
    }

    if (event.key === 'Enter') {
      if (isOpen && highlightedIndex >= 0 && flatSuggestions[highlightedIndex]) {
        event.preventDefault();
        handleSelectSuggestion(flatSuggestions[highlightedIndex]);
      } else {
        setIsOpen(false);
        onSubmitSearch(value.trim());
      }
    }
  }

  return (
    <div ref={wrapperRef} className={`relative ${containerClassName}`}>
      <div
        className={
          showSearchButton
            ? 'flex flex-col sm:flex-row gap-2 bg-white p-1.5 border border-slate-300 rounded-xl shadow-sm focus-within:ring-2 focus-within:ring-blue-600 focus-within:border-blue-600'
            : 'relative flex items-center'
        }
      >
        <div className="relative flex-1 flex items-center">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            role="combobox"
            aria-expanded={isOpen}
            aria-autocomplete="list"
            aria-label="Search services or shops"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => {
              if (value.trim().length > 0 && flatSuggestions.length > 0) {
                setIsOpen(true);
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className={
              inputClassName ||
              'w-full pl-10 pr-3 py-2 text-sm text-slate-900 bg-transparent focus:outline-none'
            }
          />
        </div>

        {showSearchButton && (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onSubmitSearch(value.trim());
            }}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Search
          </button>
        )}
      </div>

      {/* Live Autocomplete Suggestions Dropdown */}
      {isOpen && flatSuggestions.length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40 max-h-80 overflow-y-auto"
        >
          {suggestedCategories.length > 0 && (
            <div className="py-1.5 border-b border-slate-100">
              <p className="px-3.5 py-1 text-[11px] font-semibold text-slate-400">
                Categories &amp; Services
              </p>
              {suggestedCategories.map((cat, idx) => {
                const isSelected = highlightedIndex === idx;
                return (
                  <button
                    key={`cat-${cat}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() =>
                      handleSelectSuggestion({
                        kind: 'category',
                        label: `${cat} (Service)`,
                        category: cat,
                      })
                    }
                    className={`w-full px-3.5 py-2 text-left text-sm flex items-center gap-2.5 transition-colors ${
                      isSelected ? 'bg-blue-50 text-blue-800' : 'text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                    <span className="font-medium">{cat}</span>
                    <span className="text-xs text-slate-400">(Service)</span>
                  </button>
                );
              })}
            </div>
          )}

          {suggestedShops.length > 0 && (
            <div className="py-1.5">
              <p className="px-3.5 py-1 text-[11px] font-semibold text-slate-400">
                Matching Shops
              </p>
              {suggestedShops.map((shop, idx) => {
                const flatIndex = suggestedCategories.length + idx;
                const isSelected = highlightedIndex === flatIndex;
                const statusSummary = getShopStatusSummary(
                  shop.open_time,
                  shop.close_time,
                  nowTick,
                  shop.weekly_hours
                );
                const openNow = statusSummary.isOpen;

                return (
                  <button
                    key={`shop-${shop.id}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(flatIndex)}
                    onClick={() => handleSelectSuggestion({ kind: 'shop', shop })}
                    className={`w-full px-3.5 py-2 text-left text-sm flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-blue-50 text-blue-900' : 'text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Store className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="font-medium truncate">{shop.name}</span>
                      <span className="text-xs text-slate-500 truncate">
                        • {shop.category} · {shop.area}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold shrink-0 whitespace-nowrap tabular-nums ${
                        openNow ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          openNow ? 'bg-emerald-600' : 'bg-red-600'
                        }`}
                        aria-hidden="true"
                      />
                      {statusSummary.badgeLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
