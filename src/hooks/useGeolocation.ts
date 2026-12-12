import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoFix } from '../types/tagxy';

export type GeoStatus = 'idle' | 'searching' | 'ready' | 'denied' | 'unavailable';

export function useGeolocation() {
  const [fix, setFix] = useState<GeoFix | null>(null);
  const [status, setStatus] = useState<GeoStatus>(() =>
    typeof navigator !== 'undefined' && 'geolocation' in navigator
      ? 'searching'
      : 'unavailable'
  );
  const [error, setError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const handleSuccess = useCallback((pos: GeolocationPosition) => {
    setFix({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyMeters: Math.round(pos.coords.accuracy || 0),
      timestamp: pos.timestamp || Date.now(),
      heading: pos.coords.heading,
    });
    setStatus('ready');
    setError(null);
  }, []);

  const handleError = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      setStatus('denied');
      setError('Location permission denied. Enable GPS or drop pins manually.');
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      setError('GPS signal weak indoors. Keep moving or adjust pin on map.');
    } else if (err.code === err.TIMEOUT) {
      setError('GPS lock timed out. Retrying…');
    } else {
      setError(err.message || 'Location error.');
    }
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unavailable');
      setError('Geolocation is not supported by this browser.');
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      handleSuccess,
      handleError,
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000,
      }
    );

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [handleError, handleSuccess]);

  const requestCurrentFix = useCallback((): Promise<GeoFix | null> => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        resolve(fix);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const next: GeoFix = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyMeters: Math.round(pos.coords.accuracy || 0),
            timestamp: pos.timestamp || Date.now(),
            heading: pos.coords.heading,
          };
          setFix(next);
          setStatus('ready');
          setError(null);
          resolve(next);
        },
        (err) => {
          handleError(err);
          resolve(fix);
        },
        {
          enableHighAccuracy: true,
          maximumAge: 4000,
          timeout: 8000,
        }
      );
    });
  }, [fix, handleError]);

  return {
    fix,
    status,
    error,
    requestCurrentFix,
  };
}
