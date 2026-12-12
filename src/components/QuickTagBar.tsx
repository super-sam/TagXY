import { Compass, List, Map as MapIcon } from 'lucide-react';
import { CATEGORIES, type ActiveView, type PinCategory } from '../types/tagxy';
import { CategoryIcon } from './CategoryIcon';

interface QuickTagBarProps {
  activeView: ActiveView;
  pinCount: number;
  disabled?: boolean;
  onChangeView: (view: ActiveView) => void;
  onQuickTag: (category: PinCategory) => void;
}

export function QuickTagBar({
  activeView,
  pinCount,
  disabled = false,
  onChangeView,
  onQuickTag,
}: QuickTagBarProps) {
  return (
    <nav
      aria-label="Quick tag and navigation dock"
      className="relative z-30 bg-[#0f172a]/96 backdrop-blur-md border-t border-slate-800 px-3 pt-2.5 pb-safe"
    >
      <div className="max-w-3xl mx-auto space-y-2.5">
        {/* One-Tap Quick Tag Presets */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              id={`btn-quicktag-${cat.id}`}
              type="button"
              disabled={disabled}
              onClick={() => onQuickTag(cat.id)}
              className={`group flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border border-slate-700/70 transition-all active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none ${cat.bgClass}`}
            >
              <CategoryIcon category={cat.id} className={`w-5 h-5 ${cat.textClass}`} />
              <span className="text-[11px] font-semibold tracking-tight text-slate-100 leading-none truncate max-w-full">
                {cat.shortLabel}
              </span>
            </button>
          ))}
        </div>

        {/* View Switcher Strip */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/95 border border-slate-800">
          <button
            id="tab-view-map"
            type="button"
            onClick={() => onChangeView('map')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeView === 'map'
                ? 'bg-slate-800 text-sky-300 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MapIcon className="w-4 h-4" />
            <span>Map</span>
          </button>

          <button
            id="tab-view-pins"
            type="button"
            onClick={() => onChangeView('pins')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeView === 'pins'
                ? 'bg-slate-800 text-sky-300 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <List className="w-4 h-4" />
            <span>Pins ({pinCount})</span>
          </button>

          <button
            id="tab-view-radar"
            type="button"
            onClick={() => onChangeView('radar')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeView === 'radar'
                ? 'bg-sky-500/20 text-sky-300 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Compass className="w-4 h-4" />
            <span>Find Tag</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
