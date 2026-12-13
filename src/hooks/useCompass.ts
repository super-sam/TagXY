import { useCallback, useEffect, useRef, useState } from 'react';

interface DeviceOrientationEventWithWebkit extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface DeviceOrientationEventConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export type CompassPermissionState =
  | 'unknown'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unsupported';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Shortest signed angular difference from `from` to `to` in degrees [-180, 180).
 */
export function shortestAngleDelta(from: number, to: number): number {
  return (((to - from) % 360) + 540) % 360 - 180;
}

function getScreenAngle(): number {
  if (typeof window === 'undefined') return 0;
  const angle = window.screen?.orientation?.angle;
  return typeof angle === 'number' ? angle : 0;
}

/**
 * Computes tilt-compensated compass heading [0, 360) from W3C DeviceOrientation angles.
 */
function computeAndroidHeading(
  alpha: number,
  beta: number | null,
  gamma: number | null
): number {
  const screenAngle = getScreenAngle();

  // When held upright/tilted toward user (common walking posture), project rear-camera (-Z) onto Earth E-N plane
  if (
    typeof beta === 'number' &&
    typeof gamma === 'number' &&
    !Number.isNaN(beta) &&
    !Number.isNaN(gamma) &&
    beta > 35 &&
    beta < 145
  ) {
    const a = alpha * DEG_TO_RAD;
    const b = beta * DEG_TO_RAD;
    const g = gamma * DEG_TO_RAD;

    const cA = Math.cos(a);
    const sA = Math.sin(a);
    const sB = Math.sin(b);
    const cG = Math.cos(g);
    const sG = Math.sin(g);

    const zx = cA * sG + sA * sB * cG;
    const zy = sA * sG - cA * sB * cG;

    let heading = Math.atan2(-zx, -zy) * RAD_TO_DEG + screenAngle;
    heading = ((heading % 360) + 360) % 360;
    return heading;
  }

  return (((360 - alpha + screenAngle) % 360) + 360) % 360;
}

export function useCompass(active: boolean) {
  // Normalized display heading [0, 360)
  const [heading, setHeading] = useState<number | null>(null);
  // Continuous unwrapped heading (may go <0 or >=360) so SVG/CSS never whip-spins across 0°/360°
  const [unwrappedHeading, setUnwrappedHeading] = useState<number | null>(null);
  const [isAbsolute, setIsAbsolute] = useState(false);
  const [permissionState, setPermissionState] =
    useState<CompassPermissionState>(() => {
      if (
        typeof window === 'undefined' ||
        !('DeviceOrientationEvent' in window)
      ) {
        return 'unsupported';
      }
      const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventConstructorWithPermission;
      if (typeof ctor.requestPermission === 'function') {
        return 'prompt';
      }
      return 'granted';
    });

  // Sensor smoothing refs (avoid 60Hz raw state thrashing)
  const rawTargetRef = useRef<number | null>(null);
  const smoothedRef = useRef<number | null>(null);
  const unwrappedRef = useRef<number | null>(null);
  const lastCommittedRef = useRef<number | null>(null);
  const hasAbsoluteSourceRef = useRef(false);

  const requestPermission = useCallback(async (): Promise<boolean> => {
    if (
      typeof window === 'undefined' ||
      !('DeviceOrientationEvent' in window)
    ) {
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

    hasAbsoluteSourceRef.current = false;
    let rafId: number | null = null;
    let lastFrameTime = 0;

    const handleOrientation = (event: Event) => {
      const e = event as DeviceOrientationEventWithWebkit;
      const isAbsoluteEvent =
        event.type === 'deviceorientationabsolute' || Boolean(e.absolute);

      // 1. iOS CoreMotion compass (already tilt-compensated & true/magnetic north)
      if (
        typeof e.webkitCompassHeading === 'number' &&
        !Number.isNaN(e.webkitCompassHeading)
      ) {
        // Ignore uncalibrated negative accuracy readings from CoreMotion
        if (
          typeof e.webkitCompassAccuracy === 'number' &&
          e.webkitCompassAccuracy < 0
        ) {
          return;
        }
        hasAbsoluteSourceRef.current = true;
        setIsAbsolute(true);
        rawTargetRef.current = ((e.webkitCompassHeading % 360) + 360) % 360;
        return;
      }

      // 2. Android / W3C: NEVER mix relative `deviceorientation` with `deviceorientationabsolute`
      //    (mixing both reference frames is the #1 cause of violent live compass flickering!)
      if (isAbsoluteEvent) {
        hasAbsoluteSourceRef.current = true;
        setIsAbsolute(true);
      } else if (hasAbsoluteSourceRef.current) {
        return;
      }

      if (typeof e.alpha === 'number' && !Number.isNaN(e.alpha)) {
        rawTargetRef.current = computeAndroidHeading(e.alpha, e.beta, e.gamma);
      }
    };

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);

      // Throttle visual commits to ~25-30fps for buttery stability without React thrash
      if (now - lastFrameTime < 34) return;
      lastFrameTime = now;

      const target = rawTargetRef.current;
      if (target === null) return;

      if (smoothedRef.current === null || unwrappedRef.current === null) {
        smoothedRef.current = target;
        unwrappedRef.current = target;
        lastCommittedRef.current = target;
        setHeading(target);
        setUnwrappedHeading(target);
        return;
      }

      const delta = shortestAngleDelta(smoothedRef.current, target);

      // Deadband: ignore tiny indoor magnetometer noise (< 0.7°) when phone is held steady
      if (Math.abs(delta) < 0.7) {
        return;
      }

      // Adaptive exponential smoothing: strong damping on small noise, responsive on real turns
      const factor = Math.abs(delta) > 25 ? 0.24 : Math.abs(delta) > 8 ? 0.16 : 0.1;
      const step = delta * factor;

      const nextSmoothed = ((smoothedRef.current + step) % 360 + 360) % 360;
      const nextUnwrapped = unwrappedRef.current + step;

      smoothedRef.current = nextSmoothed;
      unwrappedRef.current = nextUnwrapped;

      // Only trigger React update if visible angle changed by >= 0.4°
      if (
        lastCommittedRef.current === null ||
        Math.abs(nextUnwrapped - lastCommittedRef.current) >= 0.4
      ) {
        lastCommittedRef.current = nextUnwrapped;
        setHeading(nextSmoothed);
        setUnwrappedHeading(nextUnwrapped);
      }
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener(
        'deviceorientationabsolute',
        handleOrientation,
        true
      );
      window.removeEventListener('deviceorientation', handleOrientation, true);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [active, permissionState]);

  return {
    heading,
    unwrappedHeading,
    isAbsolute,
    permissionState,
    requestPermission,
  };
}
