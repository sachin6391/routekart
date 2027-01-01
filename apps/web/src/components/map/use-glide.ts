'use client';

import L from 'leaflet';
import { useEffect, type RefObject } from 'react';

const ANIMATION_MS = 1500;
/** Farther than this, a marker jumps instead of gliding. */
const MAX_ANIMATED_METRES = 2000;

/** Glides the marker from where it is to (lat, lng). */
export function useGlide(marker: RefObject<L.Marker | null>, lat: number, lng: number): void {
  useEffect(() => {
    const m = marker.current;
    if (!m) return;
    const from = m.getLatLng();
    const to = L.latLng(lat, lng);
    if (from.equals(to)) return;
    if (document.hidden || from.distanceTo(to) > MAX_ANIMATED_METRES) {
      m.setLatLng(to);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ANIMATION_MS);
      m.setLatLng([from.lat + (to.lat - from.lat) * k, from.lng + (to.lng - from.lng) * k]);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // A newer position cancels this one and glides on from wherever the marker is now.
    return () => cancelAnimationFrame(frame);
  }, [marker, lat, lng]);
}
