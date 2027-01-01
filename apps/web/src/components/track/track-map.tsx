'use client';

import 'leaflet/dist/leaflet.css';
import type { TrackingPoint } from '@routekart/shared';
import L from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import { useGlide } from '@/components/map/use-glide';

/** Rendered only in the browser (Leaflet needs `window`); loaded with next/dynamic. */

interface TrackMapProps {
  rider: TrackingPoint | null;
  destination: TrackingPoint | null;
}

const riderIcon = L.divIcon({
  className: '',
  html: '<div style="width:40px;height:40px;border-radius:9999px;background:#d97706;border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6h2l3 7.5M5.5 17.5 9 10h6l3.5 7.5M9 10 7 6H5"/></svg></div>',
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

const homeIcon = L.divIcon({
  className: '',
  html: '<div style="width:36px;height:36px;border-radius:9999px;background:#18181b;border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/></svg></div>',
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});

function RiderMarker({ point }: { point: TrackingPoint }) {
  const ref = useRef<L.Marker | null>(null);
  // The first position only: after that useGlide moves the marker.
  const [initial] = useState<[number, number]>(() => [point.lat, point.lng]);
  useGlide(ref, point.lat, point.lng);
  return <Marker ref={ref} position={initial} icon={riderIcon} zIndexOffset={1000} />;
}

/**
 * Keeps both markers in view: fits them when the rider first appears, and again whenever the
 * rider moves out of the visible area. Between those, the customer can pan and zoom freely.
 */
function KeepInView({ rider, destination }: TrackMapProps) {
  const map = useMap();
  const fitted = useRef(false);
  useEffect(() => {
    const points = [rider, destination].filter((p): p is TrackingPoint => p !== null);
    if (points.length === 0) return;
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
    const outside = rider ? !map.getBounds().pad(-0.1).contains([rider.lat, rider.lng]) : false;
    if (fitted.current && !outside) return;
    if (points.length === 1) map.setView(bounds.getCenter(), 15);
    else map.fitBounds(bounds, { padding: [56, 56], maxZoom: 16 });
    fitted.current = points.length > 1;
  }, [map, rider, destination]);
  return null;
}

export default function TrackMap({ rider, destination }: TrackMapProps) {
  const center = rider ?? destination;
  if (!center) return null;
  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={15}
      className="isolate size-full"
      scrollWheelZoom={false}
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
      />
      {destination ? (
        <Marker position={[destination.lat, destination.lng]} icon={homeIcon} />
      ) : null}
      {rider ? <RiderMarker point={rider} /> : null}
      <KeepInView rider={rider} destination={destination} />
    </MapContainer>
  );
}
