import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Check,
  Crosshair,
  Loader2,
  Moon,
  Move,
  Sun,
  X,
} from 'lucide-react';
import { CATEGORY_MAP, type GeoFix, type Waypoint } from '../types/tagxy';
import { OSM_TILE_URL_TEMPLATE } from '../lib/geo';
import { getCategorySvgPath } from './CategoryIcon';
import type { LocateResult } from '../hooks/useGeolocation';

interface VenueMapProps {
  pins: Waypoint[];
  selectedPinId: string | null;
  adjustingPinId: string | null;
  userFix: GeoFix | null;
  recenterNonce: number;
  onLocateMe: () => Promise<LocateResult>;
  onNotify: (message: string) => void;
  onSelectPin: (pinId: string) => void;
  onPinDragged: (pinId: string, lat: number, lng: number) => void;
  onStopAdjusting: () => void;
  onMapCenterChange?: (lat: number, lng: number) => void;
}

const DEFAULT_CENTER: [number, number] = [28.6139, 77.209]; // Default fallback until GPS/pin centers

function buildPinIcon(pin: Waypoint, isSelected: boolean, isAdjusting: boolean): L.DivIcon {
  const meta = CATEGORY_MAP[pin.category];
  const svgInner = getCategorySvgPath(pin.category);
  const ring = isAdjusting
    ? 'box-shadow: 0 0 0 4px #f59e0b, 0 8px 20px rgba(0,0,0,0.6); transform: scale(1.15);'
    : isSelected
      ? 'box-shadow: 0 0 0 3px #f8fafc, 0 6px 16px rgba(0,0,0,0.55); transform: scale(1.08);'
      : 'box-shadow: 0 4px 12px rgba(0,0,0,0.5);';

  const safeLabel = pin.label
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return L.divIcon({
    className: 'tagxy-pin-icon',
    iconSize: [40, 48],
    iconAnchor: [20, 44],
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
        <div style="
          width:36px;height:36px;border-radius:12px;
          background:${meta.hex};color:#0f172a;
          display:flex;align-items:center;justify-content:center;
          border:2px solid #0f172a;
          transition:transform 150ms ease;
          ${ring}
        ">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            ${svgInner}
          </svg>
        </div>
        <div style="
          width:0;height:0;
          border-left:6px solid transparent;
          border-right:6px solid transparent;
          border-top:7px solid ${meta.hex};
          margin-top:-1px;
        "></div>
        <div style="
          margin-top:2px;padding:2px 6px;border-radius:6px;
          background:rgba(15,23,42,0.92);color:#f8fafc;
          font-size:11px;font-weight:600;white-space:nowrap;
          border:1px solid rgba(148,163,184,0.28);
          max-width:130px;overflow:hidden;text-overflow:ellipsis;
        ">${safeLabel}</div>
      </div>
    `,
  });
}

function buildUserIcon(): L.DivIcon {
  return L.divIcon({
    className: 'tagxy-user-dot',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `
      <div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
        <span class="tagxy-user-pulse" style="position:absolute;inset:0;border-radius:9999px;background:rgba(56,189,248,0.45);"></span>
        <span style="position:relative;width:14px;height:14px;border-radius:9999px;background:#38bdf8;border:2.5px solid #f8fafc;box-shadow:0 2px 8px rgba(0,0,0,0.5);"></span>
      </div>
    `,
  });
}

export function VenueMap({
  pins,
  selectedPinId,
  adjustingPinId,
  userFix,
  recenterNonce,
  onLocateMe,
  onNotify,
  onSelectPin,
  onPinDragged,
  onStopAdjusting,
  onMapCenterChange,
}: VenueMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const circlesRef = useRef<Map<string, L.Circle>>(new Map());
  const userMarkerRef = useRef<L.Marker | null>(null);
  const userAccuracyRef = useRef<L.Circle | null>(null);
  const hasCenteredRef = useRef(false);

  const [darkTiles, setDarkTiles] = useState(true);
  const [locating, setLocating] = useState(false);
  const [pendingDragCoords, setPendingDragCoords] = useState<{
    pinId: string;
    lat: number;
    lng: number;
  } | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 17,
      minZoom: 3,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer(OSM_TILE_URL_TEMPLATE, {
      maxZoom: 19,
      maxNativeZoom: 18,
      crossOrigin: true,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    map.on('moveend', () => {
      const c = map.getCenter();
      onMapCenterChange?.(c.lat, c.lng);
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      markersRef.current.clear();
      circlesRef.current.clear();
      userMarkerRef.current = null;
      userAccuracyRef.current = null;
    };
  }, [onMapCenterChange]);

  // Center on first GPS fix or first pin if not yet centered
  useEffect(() => {
    const map = mapRef.current;
    if (!map || hasCenteredRef.current) return;

    if (userFix) {
      map.setView([userFix.lat, userFix.lng], 17, { animate: false });
      hasCenteredRef.current = true;
      onMapCenterChange?.(userFix.lat, userFix.lng);
    } else if (pins.length > 0) {
      map.setView([pins[0].lat, pins[0].lng], 17, { animate: false });
      hasCenteredRef.current = true;
      onMapCenterChange?.(pins[0].lat, pins[0].lng);
    }
  }, [userFix, pins, onMapCenterChange]);

  // Update live user location dot + accuracy circle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!userFix) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      userAccuracyRef.current?.remove();
      userAccuracyRef.current = null;
      return;
    }

    const latLng: [number, number] = [userFix.lat, userFix.lng];
    if (!userMarkerRef.current) {
      userMarkerRef.current = L.marker(latLng, {
        icon: buildUserIcon(),
        interactive: false,
        zIndexOffset: 500,
      }).addTo(map);
    } else {
      userMarkerRef.current.setLatLng(latLng);
    }

    const radius = Math.max(4, Math.min(userFix.accuracyMeters || 10, 120));
    if (!userAccuracyRef.current) {
      userAccuracyRef.current = L.circle(latLng, {
        radius,
        color: '#38bdf8',
        weight: 1,
        opacity: 0.45,
        fillColor: '#38bdf8',
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(map);
    } else {
      userAccuracyRef.current.setLatLng(latLng);
      userAccuracyRef.current.setRadius(radius);
    }
  }, [userFix]);

  // Sync pin markers and translucent GPS accuracy circles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentIds = new Set(pins.map((p) => p.id));

    // Remove deleted pins
    for (const [id, marker] of markersRef.current.entries()) {
      if (!currentIds.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }
    for (const [id, circle] of circlesRef.current.entries()) {
      if (!currentIds.has(id)) {
        circle.remove();
        circlesRef.current.delete(id);
      }
    }

    // Add or update pins
    for (const pin of pins) {
      const isSelected = pin.id === selectedPinId;
      const isAdjusting = pin.id === adjustingPinId;
      const meta = CATEGORY_MAP[pin.category];
      const latLng: [number, number] = [pin.lat, pin.lng];

      let circle = circlesRef.current.get(pin.id);
      const circleRadius = Math.max(4, Math.min(pin.accuracyMeters || 12, 80));
      if (!circle) {
        circle = L.circle(latLng, {
          radius: circleRadius,
          color: meta.hex,
          weight: 1.25,
          opacity: pin.manuallyAdjusted ? 0.2 : 0.45,
          dashArray: pin.manuallyAdjusted ? '4 4' : undefined,
          fillColor: meta.hex,
          fillOpacity: pin.manuallyAdjusted ? 0.06 : 0.14,
          interactive: false,
        }).addTo(map);
        circlesRef.current.set(pin.id, circle);
      } else {
        circle.setLatLng(latLng);
        circle.setRadius(circleRadius);
        circle.setStyle({
          color: meta.hex,
          fillColor: meta.hex,
          opacity: pin.manuallyAdjusted ? 0.2 : 0.45,
          fillOpacity: pin.manuallyAdjusted ? 0.06 : 0.14,
          dashArray: pin.manuallyAdjusted ? '4 4' : undefined,
        });
      }

      let marker = markersRef.current.get(pin.id);
      if (!marker) {
        marker = L.marker(latLng, {
          icon: buildPinIcon(pin, isSelected, isAdjusting),
          draggable: isAdjusting,
          zIndexOffset: isAdjusting ? 1000 : isSelected ? 800 : 100,
        }).addTo(map);
        marker.on('click', () => onSelectPin(pin.id));
        markersRef.current.set(pin.id, marker);
      } else {
        marker.setLatLng(latLng);
        marker.setIcon(buildPinIcon(pin, isSelected, isAdjusting));
        marker.setZIndexOffset(isAdjusting ? 1000 : isSelected ? 800 : 100);
        if (isAdjusting) {
          marker.dragging?.enable();
        } else {
          marker.dragging?.disable();
        }
      }

      marker.off('drag');
      marker.off('dragend');
      if (isAdjusting) {
        marker.on('drag', (evt) => {
          const pos = (evt.target as L.Marker).getLatLng();
          circle?.setLatLng(pos);
        });
        marker.on('dragend', (evt) => {
          const pos = (evt.target as L.Marker).getLatLng();
          setPendingDragCoords({ pinId: pin.id, lat: pos.lat, lng: pos.lng });
        });
      }
    }
  }, [pins, selectedPinId, adjustingPinId, onSelectPin]);

  // Pan smoothly to selected pin when selected changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPinId) return;
    const pin = pins.find((p) => p.id === selectedPinId);
    if (pin) {
      map.panTo([pin.lat, pin.lng], { animate: true, duration: 0.35 });
    }
  }, [selectedPinId, pins]);

  // Reset pending drag coordinates when adjusting stops
  useEffect(() => {
    if (!adjustingPinId) {
      setPendingDragCoords(null);
    }
  }, [adjustingPinId]);

  const handleRecenter = async () => {
    const map = mapRef.current;
    if (!map) return;

    // Immediately pan to known location if we already have one
    if (userFix) {
      hasCenteredRef.current = true;
      map.setView([userFix.lat, userFix.lng], Math.max(map.getZoom(), 17), {
        animate: true,
      });
    }

    // Actively request a fresh GPS / network location fix (triggers permission prompt if needed)
    setLocating(true);
    try {
      const result = await onLocateMe();
      if (result.fix) {
        hasCenteredRef.current = true;
        map.invalidateSize();
        map.setView(
          [result.fix.lat, result.fix.lng],
          Math.max(map.getZoom(), 17),
          { animate: true }
        );
        onMapCenterChange?.(result.fix.lat, result.fix.lng);
        if (!userFix) {
          onNotify(`Location locked (±${result.fix.accuracyMeters}m)`);
        }
      } else if (result.error) {
        onNotify(result.error);
      } else {
        onNotify('Could not determine current location.');
      }
    } finally {
      setLocating(false);
    }
  };

  // Trigger recenter when requested externally (e.g. tapping the GPS status pill in TopBar)
  const lastNonceRef = useRef(recenterNonce);
  useEffect(() => {
    if (recenterNonce !== lastNonceRef.current) {
      lastNonceRef.current = recenterNonce;
      void handleRecenter();
    }
  });

  const handleConfirmDrag = () => {
    if (pendingDragCoords) {
      onPinDragged(
        pendingDragCoords.pinId,
        pendingDragCoords.lat,
        pendingDragCoords.lng
      );
    }
    setPendingDragCoords(null);
    onStopAdjusting();
  };

  const handleCancelDrag = () => {
    if (adjustingPinId) {
      const original = pins.find((p) => p.id === adjustingPinId);
      if (original) {
        markersRef.current.get(adjustingPinId)?.setLatLng([original.lat, original.lng]);
        circlesRef.current.get(adjustingPinId)?.setLatLng([original.lat, original.lng]);
      }
    }
    setPendingDragCoords(null);
    onStopAdjusting();
  };

  const adjustingPin = adjustingPinId
    ? pins.find((p) => p.id === adjustingPinId)
    : null;

  return (
    <div className={`relative w-full h-full ${darkTiles ? 'tagxy-map-dark' : ''}`}>
      <div
        ref={containerRef}
        id="tagxy-leaflet-map"
        className="w-full h-full z-0"
      />

      {/* Drag to Adjust Banner */}
      {adjustingPin && (
        <div className="absolute top-3 left-3 right-16 z-[470] max-w-md mx-auto bg-slate-900/95 backdrop-blur-md border border-amber-500/50 rounded-2xl p-3 shadow-xl">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400 shrink-0">
              <Move className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Drag to Adjust Pin
              </p>
              <p className="text-sm font-semibold text-slate-100 truncate">
                {adjustingPin.label}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Drag the highlighted marker to the exact indoor spot, then tap Save.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-3">
            <button
              id="btn-save-drag-adjust"
              type="button"
              onClick={handleConfirmDrag}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-colors"
            >
              <Check className="w-4 h-4" />
              Save Position
            </button>
            <button
              id="btn-cancel-drag-adjust"
              type="button"
              onClick={handleCancelDrag}
              className="inline-flex items-center justify-center gap-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs border border-slate-700 transition-colors"
            >
              <X className="w-4 h-4" />
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Map Controls (Recenter & Tile Theme) — top-right so never obscured by PinDetailSheet */}
      <div className="absolute right-3 top-3 z-[450] flex flex-col gap-2">
        <button
          id="btn-recenter-map"
          type="button"
          onClick={() => void handleRecenter()}
          disabled={locating}
          className="w-11 h-11 rounded-xl bg-slate-900/92 hover:bg-slate-800 active:scale-95 disabled:opacity-80 border border-slate-700/80 shadow-lg flex items-center justify-center text-sky-400 transition-all"
          title="Center on my current location"
          aria-label="Center map on current GPS location"
        >
          {locating ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Crosshair className="w-5 h-5" />
          )}
        </button>

        <button
          id="btn-toggle-map-theme"
          type="button"
          onClick={() => setDarkTiles((v) => !v)}
          className="w-11 h-11 rounded-xl bg-slate-900/92 hover:bg-slate-800 active:scale-95 border border-slate-700/80 shadow-lg flex items-center justify-center text-slate-200 transition-all"
          title={darkTiles ? 'Switch to Daylight Map Tiles' : 'Switch to Dark Map Tiles'}
          aria-label="Toggle map tile contrast"
        >
          {darkTiles ? <Sun className="w-5 h-5 text-amber-300" /> : <Moon className="w-5 h-5 text-sky-400" />}
        </button>
      </div>
    </div>
  );
}
