import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoFix } from '../types/tagxy';

export type GeoStatus = 'idle' | 'searching' | 'ready' | 'denied' | 'unavailable';

export interface LocateResult {
  fix: GeoFix | null;
  error: string | null;
}

function positionToFix(pos: GeolocationPosition): GeoFix {
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    accuracyMeters: Math.round(pos.coords.accuracy || 0),
    timestamp: pos.timestamp || Date.now(),
    heading: pos.coords.heading,
  };
}

function formatGeoError(err: GeolocationPositionError): string {
  if (err.code === err.PERMISSION_DENIED) {
    return 'Location permission denied. Allow location access in your browser settings.';
  }
  if (err.code === err.POSITION_UNAVAILABLE) {
    return 'Location unavailable right now. Check GPS/Wi-Fi or drop a pin manually.';
  }
  if (err.code === err.TIMEOUT) {
    return 'Location request timed out. Tap locate again or move closer to a window.';
  }
  return err.message || 'Unable to determine current location.';
}

function getPositionOnce(
  options: PositionOptions
): Promise<{ pos?: GeolocationPosition; err?: GeolocationPositionError }> {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ pos }),
      (err) => resolve({ err }),
      options
    );
  });
}

export function useGeolocation() {
  const [fix, setFix] = useState<GeoFix | null>(null);
  const [status, setStatus] = useState<GeoStatus>(() =>
    typeof navigator !== 'undefined' && 'geolocation' in navigator
      ? 'searching'
      : 'unavailable'
  );
  const [error, setError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const fixRef = useRef<GeoFix | null>(null);
  fixRef.current = fix;

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const startWatch = useCallback(
    (highAccuracy: boolean) => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        setStatus('unavailable');
        setError('Geolocation is not supported by this browser.');
        return;
      }

      stopWatch();

      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const next = positionToFix(pos);
          fixRef.current = next;
          setFix(next);
          setStatus('ready');
          setError(null);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            setStatus('denied');
            setError(formatGeoError(err));
            return;
          }
          // Indoors or on laptops, high-accuracy GPS frequently times out; fall back seamlessly to network/Wi-Fi location
          if (highAccuracy) {
            startWatch(false);
          } else {
            setError(formatGeoError(err));
          }
        },
        highAccuracy
          ? { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
          : { enableHighAccuracy: false, maximumAge: 30000, timeout: 20000 }
      );
    },
    [stopWatch]
  );

  useEffect(() => {
    startWatch(true);
    return stopWatch;
  }, [startWatch, stopWatch]);

  const locateNow = useCallback(async (): Promise<LocateResult> => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      const msg = 'Geolocation is not supported by this browser.';
      setStatus('unavailable');
      setError(msg);
      return { fix: fixRef.current, error: msg };
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      const msg = 'Location requires HTTPS or localhost.';
      setError(msg);
      return { fix: fixRef.current, error: msg };
    }

    setStatus((prev) => (prev === 'ready' ? 'ready' : 'searching'));

    // 1. Try high-accuracy GPS fix first
    const highAcc = await getPositionOnce({
      enableHighAccuracy: true,
      maximumAge: 4000,
      timeout: 6500,
    });

    if (highAcc.pos) {
      const next = positionToFix(highAcc.pos);
      fixRef.current = next;
      setFix(next);
      setStatus('ready');
      setError(null);
      if (watchIdRef.current === null) startWatch(true);
      return { fix: next, error: null };
    }

    if (highAcc.err && highAcc.err.code === highAcc.err.PERMISSION_DENIED) {
      const msg = formatGeoError(highAcc.err);
      setStatus('denied');
      setError(msg);
      return { fix: null, error: msg };
    }

    // 2. Fallback to standard network/Wi-Fi/cell triangulation (works indoors & on desktop)
    const fallback = await getPositionOnce({
      enableHighAccuracy: false,
      maximumAge: 60000,
      timeout: 10000,
    });

    if (fallback.pos) {
      const next = positionToFix(fallback.pos);
      fixRef.current = next;
      setFix(next);
      setStatus('ready');
      setError(null);
      if (watchIdRef.current === null) startWatch(false);
      return { fix: next, error: null };
    }

    const msg = fallback.err
      ? formatGeoError(fallback.err)
      : highAcc.err
        ? formatGeoError(highAcc.err)
        : 'Could not get current location.';
    if (fallback.err?.code === fallback.err?.PERMISSION_DENIED) {
      setStatus('denied');
    }
    setError(msg);
    return { fix: fixRef.current, error: msg };
  }, [startWatch]);

  const requestCurrentFix = useCallback(async (): Promise<GeoFix | null> => {
    const res = await locateNow();
    return res.fix;
  }, [locateNow]);

  return {
    fix,
    status,
    error,
    locateNow,
    requestCurrentFix,
  };
}
