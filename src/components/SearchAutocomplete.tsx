import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Search, Store, Tag } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { isBusinessOpenInIst } from '../utils/timeIst';

export interface ShopSuggestion {
  id: number;
  name: string;
  category: string;
  area: string;
  open_time: string;
  close_time: string;
}

interface SuggestResponse {
  categories: string[];
  shops: ShopSuggestion[];
}

type FlatSuggestion =
  | { kind: 'category'; label: string; category: string }
  | { kind: 'shop'; shop: ShopSuggestion };

interface SearchAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onSubmitSearch: (query: string) => void;
  onSelectCategory: (category: string) => void;
  onSelectShop: (shopId: number) => void;
  placeholder?: string;
  showSearchButton?: boolean;
  inputClassName?: string;
  containerClassName?: string;
}

/**
 * Google / YouTube-style live search autocomplete component:
 * - Debounces 200ms before calling GET /api/businesses/suggest?q=
 * - Groups matching Categories/Services and matching Shops with live IST Open/Closed indicator
 * - Supports ArrowUp, ArrowDown, Enter, Escape, and outside-click dismissal
 */
export function SearchAutocomplete({
  value,
  onChange,
  onSubmitSearch,
  onSelectCategory,
  onSelectShop,
  placeholder = 'Search services or shops...',
  showSearchButton = false,
  inputClassName = '',
  containerClassName = '',
}: SearchAutocompleteProps) {
  const [categories, setCategories] = useState<string[]>([]);
  const [shops, setShops] = useState<ShopSuggestion[]>([]);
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

  // Debounced (200ms) fetch to /api/businesses/suggest?q=
  useEffect(() => {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      setCategories([]);
      setShops([]);
      setIsOpen(false);
      setHighlightedIndex(-1);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest<SuggestResponse>(
          `/api/businesses/suggest?q=${encodeURIComponent(trimmed)}`
        );
        if (cancelled) return;
        setCategories(res.categories);
        setShops(res.shops);
        setIsOpen(res.categories.length > 0 || res.shops.length > 0);
        setHighlightedIndex(-1);
      } catch {
        if (!cancelled) {
          setCategories([]);
          setShops([]);
          setIsOpen(false);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value]);

  const flatSuggestions: FlatSuggestion[] = [
    ...categories.map((cat) => ({
      kind: 'category' as const,
      label: `${cat} (Service)`,
      category: cat,
    })),
    ...shops.map((shop) => ({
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
        setHighlightedIndex((prev) =>
          prev <= 0 ? flatSuggestions.length - 1 : prev - 1
        );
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
          {categories.length > 0 && (
            <div className="py-1.5 border-b border-slate-100">
              <p className="px-3.5 py-1 text-[11px] font-semibold text-slate-400">
                Categories &amp; Services
              </p>
              {categories.map((cat, idx) => {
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

          {shops.length > 0 && (
            <div className="py-1.5">
              <p className="px-3.5 py-1 text-[11px] font-semibold text-slate-400">
                Matching Shops
              </p>
              {shops.map((shop, idx) => {
                const flatIndex = categories.length + idx;
                const isSelected = highlightedIndex === flatIndex;
                const openNow = isBusinessOpenInIst(shop.open_time, shop.close_time);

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
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold shrink-0 ${
                        openNow ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          openNow ? 'bg-emerald-600' : 'bg-red-600'
                        }`}
                        aria-hidden="true"
                      />
                      {openNow ? 'Open' : 'Closed'}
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
