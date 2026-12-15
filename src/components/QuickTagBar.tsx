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

const COMPACT_LABELS: Record<PinCategory, string> = {
  checkpoint: 'Checkpoint',
  parking: 'Parking',
  entry_gate: 'Gate',
  locker: 'Locker',
  food_mart: 'Food',
  custom: 'Custom',
  stall: 'Stall',
};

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
      className="relative z-30 bg-[#0f172a]/96 backdrop-blur-md border-t border-slate-800/90 px-2.5 pt-2 pb-safe"
    >
      <div className="max-w-2xl mx-auto">
        {/* Single calm horizontal row of 1-tap quick tag presets */}
        <div
          className="grid grid-cols-6 gap-1 pb-2 border-b border-slate-800/80"
          role="group"
          aria-label="One-tap quick tag presets"
        >
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              id={`btn-quicktag-${cat.id}`}
              type="button"
              disabled={disabled}
              onClick={() => onQuickTag(cat.id)}
              title={`Quick tag ${cat.label}`}
              className="flex flex-col items-center justify-center gap-1 py-2 px-0.5 rounded-xl bg-slate-900/70 hover:bg-slate-800 active:scale-95 transition-all disabled:opacity-35 disabled:pointer-events-none"
            >
              <CategoryIcon category={cat.id} className={`w-[18px] h-[18px] ${cat.textClass}`} />
              <span className="text-[9.5px] sm:text-[10px] tracking-tight font-medium text-slate-300 leading-none truncate max-w-full">
                {COMPACT_LABELS[cat.id]}
              </span>
            </button>
          ))}
        </div>

        {/* Quiet native-style bottom tab navigation */}
        <div className="grid grid-cols-3 pt-1">
          <button
            id="tab-view-map"
            type="button"
            onClick={() => onChangeView('map')}
            className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition-colors ${
              activeView === 'map'
                ? 'text-sky-400'
                : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <MapIcon className="w-4 h-4" />
            <span>Map</span>
          </button>

          <button
            id="tab-view-pins"
            type="button"
            onClick={() => onChangeView('pins')}
            className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition-colors ${
              activeView === 'pins'
                ? 'text-sky-400'
                : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <List className="w-4 h-4" />
            <span>
              Pins{pinCount > 0 ? ` (${pinCount})` : ''}
            </span>
          </button>

          <button
            id="tab-view-radar"
            type="button"
            onClick={() => onChangeView('radar')}
            className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition-colors ${
              activeView === 'radar'
                ? 'text-sky-400'
                : 'text-slate-500 hover:text-slate-300'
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
