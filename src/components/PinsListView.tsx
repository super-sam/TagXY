import { useMemo, useState } from 'react';
import { Camera, Compass, MapPin, Search } from 'lucide-react';
import {
  CATEGORIES,
  LEGACY_CATEGORIES,
  getCategoryMeta,
  type GeoFix,
  type PinCategory,
  type Waypoint,
} from '../types/tagxy';
import {
  bearingToCardinal,
  formatDistance,
  haversineDistanceMeters,
  initialBearingDegrees,
} from '../lib/geo';
import { CategoryIcon } from './CategoryIcon';

interface PinsListViewProps {
  pins: Waypoint[];
  userFix: GeoFix | null;
  onFocusOnMap: (pinId: string) => void;
  onFindTag: (pinId: string) => void;
}

export function PinsListView({
  pins,
  userFix,
  onFocusOnMap,
  onFindTag,
}: PinsListViewProps) {
  const [query, setQuery] = useState('');
  const [filterCat, setFilterCat] = useState<PinCategory | 'all'>('all');

  const showFilters = pins.length >= 4;

  const filterCategories = useMemo(() => {
    const presentLegacy = LEGACY_CATEGORIES.filter((cat) =>
      pins.some((p) => p.category === cat.id)
    );
    return [...CATEGORIES, ...presentLegacy];
  }, [pins]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pins
      .filter((p) => (filterCat === 'all' ? true : p.category === filterCat))
      .filter((p) =>
        q
          ? p.label.toLowerCase().includes(q) ||
            (p.note?.toLowerCase().includes(q) ?? false) ||
            getCategoryMeta(p.category).label.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => {
        if (userFix) {
          const da = haversineDistanceMeters(userFix.lat, userFix.lng, a.lat, a.lng);
          const db = haversineDistanceMeters(userFix.lat, userFix.lng, b.lat, b.lng);
          return da - db;
        }
        return b.createdAt - a.createdAt;
      });
  }, [pins, filterCat, query, userFix]);

  return (
    <div className="w-full h-full overflow-y-auto sheet-scroll bg-[#0f172a] px-4 py-4">
      <div className="max-w-xl mx-auto space-y-3">
        {/* Progressive Disclosure: only show search & category pills when 4+ pins exist */}
        {showFilters && (
          <>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search pins…"
                className="w-full pl-10 pr-3 py-2.5 rounded-2xl bg-slate-900 border border-slate-800 focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setFilterCat('all')}
                className={`px-3 py-1 rounded-full text-xs font-semibold border shrink-0 transition-colors ${
                  filterCat === 'all'
                    ? 'bg-slate-800 text-sky-300 border-sky-500/40'
                    : 'bg-slate-900/60 text-slate-400 border-slate-800'
                }`}
              >
                All
              </button>
              {filterCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFilterCat(cat.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border shrink-0 transition-colors ${
                    filterCat === cat.id
                      ? 'bg-slate-800 text-slate-100 border-sky-500/40'
                      : 'bg-slate-900/60 text-slate-400 border-slate-800'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: cat.hex }}
                  />
                  {cat.shortLabel}
                </button>
              ))}
            </div>
          </>
        )}

        {filtered.length === 0 ? (
          <div className="py-20 text-center space-y-2">
            <MapPin className="w-9 h-9 text-slate-700 mx-auto" />
            <p className="text-sm font-semibold text-slate-300">
              {pins.length === 0 ? 'No saved spots yet' : 'No matching spots'}
            </p>
            <p className="text-xs text-slate-500 max-w-[240px] mx-auto">
              Tap any preset icon below to save your current spot in one tap.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {filtered.map((pin) => {
              const meta = getCategoryMeta(pin.category);
              const dist = userFix
                ? haversineDistanceMeters(userFix.lat, userFix.lng, pin.lat, pin.lng)
                : null;
              const bearing = userFix
                ? initialBearingDegrees(userFix.lat, userFix.lng, pin.lat, pin.lng)
                : null;

              return (
                <div
                  key={pin.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <button
                    type="button"
                    onClick={() => onFocusOnMap(pin.id)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center text-slate-950 shrink-0"
                      style={{ backgroundColor: meta.hex }}
                    >
                      <CategoryIcon category={pin.category} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-100 truncate">
                          {pin.label}
                        </span>
                        {pin.hasPhoto && (
                          <Camera className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5 tabular-nums truncate">
                        {meta.label}
                        {dist !== null && bearing !== null && (
                          <span className="text-sky-300 font-semibold">
                            {' '}
                            · {formatDistance(dist)} {bearingToCardinal(bearing)}
                          </span>
                        )}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onFindTag(pin.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-semibold shrink-0 transition-colors"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    Find
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
