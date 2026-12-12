import { useMemo, useState } from 'react';
import { Camera, Compass, MapPin, Search } from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_MAP,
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pins
      .filter((p) => (filterCat === 'all' ? true : p.category === filterCat))
      .filter((p) =>
        q
          ? p.label.toLowerCase().includes(q) ||
            (p.note?.toLowerCase().includes(q) ?? false) ||
            CATEGORY_MAP[p.category].label.toLowerCase().includes(q)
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
    <div className="w-full h-full overflow-y-auto sheet-scroll bg-[#0f172a] px-4 py-3">
      <div className="max-w-2xl mx-auto space-y-3">
        {/* Search & Filter */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved lockers, gates, parking…"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilterCat('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border shrink-0 transition-colors ${
              filterCat === 'all'
                ? 'bg-slate-800 text-sky-300 border-sky-500/40'
                : 'bg-slate-900/70 text-slate-400 border-slate-800'
            }`}
          >
            All ({pins.length})
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFilterCat(cat.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border shrink-0 transition-colors ${
                filterCat === cat.id
                  ? 'bg-slate-800 text-slate-100 border-sky-500/40'
                  : 'bg-slate-900/70 text-slate-400 border-slate-800'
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

        {/* Pins List */}
        {filtered.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <MapPin className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-300">
              {pins.length === 0 ? 'No waypoints saved yet' : 'No matching waypoints'}
            </p>
            <p className="text-xs text-slate-500">
              Tap any preset button below to tag your current spot in one tap.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((pin) => {
              const meta = CATEGORY_MAP[pin.category];
              const dist = userFix
                ? haversineDistanceMeters(userFix.lat, userFix.lng, pin.lat, pin.lng)
                : null;
              const bearing = userFix
                ? initialBearingDegrees(userFix.lat, userFix.lng, pin.lat, pin.lng)
                : null;

              return (
                <div
                  key={pin.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-900/85 border border-slate-800 hover:border-slate-700 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onFocusOnMap(pin.id)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-950 shrink-0"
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
                          <Camera className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 tabular-nums">
                        <span>{meta.label}</span>
                        {dist !== null && bearing !== null && (
                          <span className="text-sky-300 font-semibold">
                            · {formatDistance(dist)} {bearingToCardinal(bearing)}
                          </span>
                        )}
                      </div>
                      {pin.note && (
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {pin.note}
                        </p>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onFindTag(pin.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold shrink-0 transition-colors"
                  >
                    <Compass className="w-4 h-4" />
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
