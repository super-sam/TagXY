import { useCallback, useEffect, useState } from 'react';

interface DeviceOrientationEventWithWebkit extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

interface DeviceOrientationEventConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export type CompassPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported';

export function useCompass(active: boolean) {
  const [heading, setHeading] = useState<number | null>(null);
  const [isAbsolute, setIsAbsolute] = useState(false);
  const [permissionState, setPermissionState] = useState<CompassPermissionState>(() => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return 'unsupported';
    }
    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventConstructorWithPermission;
    if (typeof ctor.requestPermission === 'function') {
      return 'prompt';
    }
    return 'granted';
  });

  const requestPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setPermissionState('unsupported');
      return false;
    }
    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventConstructorWithPermission;
    if (typeof ctor.requestPermission === 'function') {
      try {
        const res = await ctor.requestPermission();
        setPermissionState(res);
        return res === 'granted';
      } catch {
        setPermissionState('denied');
        return false;
      }
    }
    setPermissionState('granted');
    return true;
  }, []);

  useEffect(() => {
    if (!active || permissionState !== 'granted') return;

    const getScreenAngle = (): number => {
      if (typeof window === 'undefined') return 0;
      const angle = window.screen?.orientation?.angle;
      if (typeof angle === 'number') return angle;
      return 0;
    };

    const handleOrientation = (event: Event) => {
      const e = event as DeviceOrientationEventWithWebkit;
      if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) {
        setHeading(((e.webkitCompassHeading % 360) + 360) % 360);
        setIsAbsolute(true);
        return;
      }

      if (typeof e.alpha === 'number' && !Number.isNaN(e.alpha)) {
        const raw = (360 - e.alpha + getScreenAngle()) % 360;
        setHeading((raw + 360) % 360);
        setIsAbsolute(Boolean(e.absolute || event.type === 'deviceorientationabsolute'));
      }
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);

    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrientation, true);
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [active, permissionState]);

  return {
    heading,
    isAbsolute,
    permissionState,
    requestPermission,
  };
}
