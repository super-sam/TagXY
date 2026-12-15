import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Check, Crosshair, Loader2, Move, X } from 'lucide-react';
import { getCategoryMeta, type GeoFix, type Waypoint } from '../types/tagxy';
import { isOsmHostedTileUrl } from '../lib/tiles';
import { getCategorySvgPath } from './CategoryIcon';
import type { GeoStatus, LocateResult } from '../hooks/useGeolocation';

interface VenueMapProps {
  pins: Waypoint[];
  selectedPinId: string | null;
  adjustingPinId: string | null;
  userFix: GeoFix | null;
  geoStatus: GeoStatus;
  darkTiles: boolean;
  tileUrlTemplate: string;
  recenterNonce: number;
  onLocateMe: () => Promise<LocateResult>;
  onNotify: (message: string) => void;
  onSelectPin: (pinId: string) => void;
  onPinDragged: (pinId: string, lat: number, lng: number) => void;
  onStopAdjusting: () => void;
  onMapCenterChange?: (lat: number, lng: number) => void;
}

const DEFAULT_CENTER: [number, number] = [28.6139, 77.209];

function buildPinIcon(pin: Waypoint, isSelected: boolean, isAdjusting: boolean): L.DivIcon {
  const meta = getCategoryMeta(pin.category);
  const svgInner = getCategorySvgPath(pin.category);
  const ring = isAdjusting
    ? 'box-shadow: 0 0 0 4px #f59e0b, 0 8px 20px rgba(0,0,0,0.55); transform: scale(1.14);'
    : isSelected
      ? 'box-shadow: 0 0 0 3px #f8fafc, 0 6px 16px rgba(0,0,0,0.5); transform: scale(1.08);'
      : 'box-shadow: 0 4px 12px rgba(0,0,0,0.45);';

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
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            ${svgInner}
          </svg>
        </div>
        <div style="
          width:0;height:0;
          border-left:5px solid transparent;
          border-right:5px solid transparent;
          border-top:6px solid ${meta.hex};
          margin-top:-1px;
        "></div>
        <div style="
          margin-top:2px;padding:2px 7px;border-radius:9999px;
          background:rgba(15,23,42,0.9);color:#f8fafc;
          font-size:11px;font-weight:600;white-space:nowrap;
          border:1px solid rgba(148,163,184,0.22);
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
  geoStatus,
  darkTiles,
  tileUrlTemplate,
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
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const circlesRef = useRef<Map<string, L.Circle>>(new Map());
  const userMarkerRef = useRef<L.Marker | null>(null);
  const userAccuracyRef = useRef<L.Circle | null>(null);
  const hasCenteredRef = useRef(false);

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
      tileLayerRef.current = null;
      markersRef.current.clear();
      circlesRef.current.clear();
      userMarkerRef.current = null;
      userAccuracyRef.current = null;
    };
  }, [onMapCenterChange]);

  // Mount or swap Leaflet tile layer whenever tileUrlTemplate changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    tileLayerRef.current?.remove();
    const attribution = isOsmHostedTileUrl(tileUrlTemplate)
      ? '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
      : 'Custom Tile Source';

    tileLayerRef.current = L.tileLayer(tileUrlTemplate, {
      maxZoom: 19,
      maxNativeZoom: 18,
      crossOrigin: true,
      attribution,
    }).addTo(map);
  }, [tileUrlTemplate]);

  // Center on first GPS fix or first pin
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

  // Live user location marker + accuracy ring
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
        opacity: 0.4,
        fillColor: '#38bdf8',
        fillOpacity: 0.1,
        interactive: false,
      }).addTo(map);
    } else {
      userAccuracyRef.current.setLatLng(latLng);
      userAccuracyRef.current.setRadius(radius);
    }
  }, [userFix]);

  // Sync pin markers and translucent accuracy circles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentIds = new Set(pins.map((p) => p.id));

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

    for (const pin of pins) {
      const isSelected = pin.id === selectedPinId;
      const isAdjusting = pin.id === adjustingPinId;
      const meta = getCategoryMeta(pin.category);
      const latLng: [number, number] = [pin.lat, pin.lng];

      let circle = circlesRef.current.get(pin.id);
      const circleRadius = Math.max(4, Math.min(pin.accuracyMeters || 12, 80));
      if (!circle) {
        circle = L.circle(latLng, {
          radius: circleRadius,
          color: meta.hex,
          weight: 1.25,
          opacity: pin.manuallyAdjusted ? 0.18 : 0.42,
          dashArray: pin.manuallyAdjusted ? '4 4' : undefined,
          fillColor: meta.hex,
          fillOpacity: pin.manuallyAdjusted ? 0.05 : 0.12,
          interactive: false,
        }).addTo(map);
        circlesRef.current.set(pin.id, circle);
      } else {
        circle.setLatLng(latLng);
        circle.setRadius(circleRadius);
        circle.setStyle({
          color: meta.hex,
          fillColor: meta.hex,
          opacity: pin.manuallyAdjusted ? 0.18 : 0.42,
          fillOpacity: pin.manuallyAdjusted ? 0.05 : 0.12,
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

  // Pan smoothly to selected pin
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPinId) return;
    const pin = pins.find((p) => p.id === selectedPinId);
    if (pin) {
      map.panTo([pin.lat, pin.lng], { animate: true, duration: 0.35 });
    }
  }, [selectedPinId, pins]);

  useEffect(() => {
    if (!adjustingPinId) setPendingDragCoords(null);
  }, [adjustingPinId]);

  const handleRecenter = async () => {
    const map = mapRef.current;
    if (!map) return;

    if (userFix) {
      hasCenteredRef.current = true;
      map.setView([userFix.lat, userFix.lng], Math.max(map.getZoom(), 17), {
        animate: true,
      });
    }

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
        markersRef.current
          .get(adjustingPinId)
          ?.setLatLng([original.lat, original.lng]);
        circlesRef.current
          .get(adjustingPinId)
          ?.setLatLng([original.lat, original.lng]);
      }
    }
    setPendingDragCoords(null);
    onStopAdjusting();
  };

  const adjustingPin = adjustingPinId
    ? pins.find((p) => p.id === adjustingPinId)
    : null;

  const hasOpenPinCard = Boolean(selectedPinId && !adjustingPinId);

  return (
    <div className={`relative w-full h-full ${darkTiles ? 'tagxy-map-dark' : ''}`}>
      <div
        ref={containerRef}
        id="tagxy-leaflet-map"
        className="w-full h-full z-0"
      />

      {/* Drag to Adjust Banner */}
      {adjustingPin && (
        <div className="absolute top-16 left-3 right-3 z-[470] max-w-md mx-auto bg-slate-900/95 backdrop-blur-md border border-amber-500/45 rounded-2xl p-3 shadow-xl">
          <div className="flex items-center gap-2.5">
            <Move className="w-4 h-4 text-amber-400 shrink-0" />
            <p className="text-xs text-slate-200 flex-1 truncate">
              Drag <strong className="text-slate-50">{adjustingPin.label}</strong> to exact spot
            </p>
            <button
              id="btn-cancel-drag-adjust"
              type="button"
              onClick={handleCancelDrag}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100"
              aria-label="Cancel adjust"
            >
              <X className="w-4 h-4" />
            </button>
            <button
              id="btn-save-drag-adjust"
              type="button"
              onClick={handleConfirmDrag}
              className="inline-flex items-center gap-1 py-1.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
            >
              <Check className="w-3.5 h-3.5" />
              Save
            </button>
          </div>
        </div>
      )}

      {/* Single Crisp Locate Me FAB (Jakob's Law: bottom-right in thumb zone, lifts above PinDetailSheet) */}
      <button
        id="btn-recenter-map"
        type="button"
        onClick={() => void handleRecenter()}
        disabled={locating}
        className={`absolute right-3.5 z-[450] w-12 h-12 rounded-full bg-slate-900/92 hover:bg-slate-800 active:scale-95 disabled:opacity-80 backdrop-blur-md border border-slate-700/80 shadow-xl flex items-center justify-center text-sky-400 transition-all duration-200 ${
          hasOpenPinCard ? 'bottom-[192px]' : 'bottom-6'
        }`}
        title={
          userFix
            ? `Center on my location (±${userFix.accuracyMeters}m)`
            : 'Locate my current position'
        }
        aria-label="Center map on current GPS location"
      >
        {locating ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <Crosshair className="w-5 h-5" />
        )}
        {/* Quiet GPS health indicator dot */}
        <span
          className={`absolute top-2 right-2 w-2 h-2 rounded-full ${
            userFix
              ? 'bg-emerald-400'
              : geoStatus === 'denied'
                ? 'bg-rose-500'
                : 'bg-sky-400 animate-pulse'
          }`}
        />
      </button>
    </div>
  );
}
