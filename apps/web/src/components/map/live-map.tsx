'use client';

import 'leaflet/dist/leaflet.css';
import type { RiderLive, RiderRoute, RiderStatus } from '@routekart/shared';
import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { useNow } from '@/hooks/use-live-riders';
import {
  formatAgo,
  formatBattery,
  formatSpeedKmh,
  RIDER_STATUS_COLOR,
  RIDER_STATUS_LABEL,
} from '@/lib/format';
import { RouteLayer } from './route-layer';
import { useGlide } from './use-glide';

/** Rendered only in the browser (Leaflet needs `window`); see the map page's dynamic import. */

export interface MapShop {
  name: string;
  lat: number;
  lng: number;
}

interface LiveMapProps {
  riders: RiderLive[];
  shop: MapShop;
  selectedId: string | null;
  /** Changes on every click in the list, so the same rider can be centred again. */
  focusKey: number;
  onSelect: (riderId: string) => void;
  /** The selected rider's route, drawn as a line with numbered stops. */
  route?: RiderRoute | null;
}

type Located = RiderLive & { lat: number; lng: number };
const hasLocation = (r: RiderLive): r is Located => r.lat !== null && r.lng !== null;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    (parts.length > 1
      ? `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`
      : name.slice(0, 2)
    ).toUpperCase() || '?'
  );
}

function riderIcon(name: string, status: RiderStatus, selected: boolean): L.DivIcon {
  const ring = selected ? '0 0 0 4px rgba(37,99,235,.55)' : '0 1px 4px rgba(0,0,0,.45)';
  return L.divIcon({
    className: '',
    html: `<div style="width:34px;height:34px;border-radius:9999px;background:${RIDER_STATUS_COLOR[status]};color:#fff;border:3px solid #fff;box-shadow:${ring};display:flex;align-items:center;justify-content:center;font:700 12px system-ui,sans-serif">${escapeHtml(initials(name))}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
  });
}

const shopIcon = L.divIcon({
  className: '',
  html: '<div style="width:30px;height:30px;border-radius:8px;background:#18181b;color:#fff;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font-size:16px">🏪</div>',
  iconSize: [30, 30],
  iconAnchor: [15, 15],
  popupAnchor: [0, -16],
});

// Leaflet gives <p> in popups large margins, so popups use divs.
function RiderPopup({ rider }: { rider: Located }) {
  const now = useNow();
  return (
    <div className="min-w-44 space-y-1 text-sm">
      <div className="text-base font-semibold">{rider.name || 'Rider'}</div>
      <div>
        <span
          className="mr-1.5 inline-block size-2.5 rounded-full align-middle"
          style={{ background: RIDER_STATUS_COLOR[rider.status] }}
          aria-hidden
        />
        {RIDER_STATUS_LABEL[rider.status]}
      </div>
      <div>Speed: {formatSpeedKmh(rider.speed)}</div>
      <div>Battery: {formatBattery(rider.battery)}</div>
      <div>Last seen: {formatAgo(rider.recordedAt, now)}</div>
      <div>
        Active orders: {rider.activeOrders} / {rider.maxOrders}
      </div>
    </div>
  );
}

function RiderMarker({
  rider,
  selected,
  onSelect,
  register,
}: {
  rider: Located;
  selected: boolean;
  onSelect: (id: string) => void;
  register: (id: string, marker: L.Marker | null) => void;
}) {
  const ref = useRef<L.Marker | null>(null);
  // The first position only: after that useGlide moves the marker, not React-Leaflet.
  const [initial] = useState<[number, number]>(() => [rider.lat, rider.lng]);
  const icon = useMemo(
    () => riderIcon(rider.name, rider.status, selected),
    [rider.name, rider.status, selected],
  );
  useGlide(ref, rider.lat, rider.lng);

  return (
    <Marker
      ref={(m) => {
        ref.current = m;
        register(rider.riderId, m);
      }}
      position={initial}
      icon={icon}
      zIndexOffset={selected ? 1000 : 0}
      eventHandlers={{ click: () => onSelect(rider.riderId) }}
    >
      <Popup>
        <RiderPopup rider={rider} />
      </Popup>
    </Marker>
  );
}

/** Fits the shop and every located rider in view, once, when the first data arrives. */
function FitOnce({ points }: { points: [number, number][] }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || points.length < 2) return;
    done.current = true;
    map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 16 });
  }, [map, points]);
  return null;
}

function FocusSelected({
  rider,
  focusKey,
  markers,
}: {
  rider: Located | undefined;
  focusKey: number;
  markers: Map<string, L.Marker>;
}) {
  const map = useMap();
  const riderId = rider?.riderId;
  const lat = rider?.lat;
  const lng = rider?.lng;
  useEffect(() => {
    if (!riderId || lat === undefined || lng === undefined) return;
    map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: 0.8 });
    markers.get(riderId)?.openPopup();
    // Only when the user picks a rider, not on every ping.
  }, [focusKey, riderId]);
  return null;
}

export default function LiveMap({
  riders,
  shop,
  selectedId,
  focusKey,
  onSelect,
  route,
}: LiveMapProps) {
  const markers = useRef(new Map<string, L.Marker>()).current;
  const located = riders.filter(hasLocation);
  const points = useMemo<[number, number][]>(
    () => [[shop.lat, shop.lng], ...located.map((r): [number, number] => [r.lat, r.lng])],
    // Recomputed when the set of located riders changes, not on every move.
    [shop.lat, shop.lng, located.length],
  );
  const register = (id: string, marker: L.Marker | null) => {
    if (marker) markers.set(id, marker);
    else markers.delete(id);
  };

  return (
    <MapContainer
      center={[shop.lat, shop.lng]}
      zoom={14}
      className="isolate size-full"
      scrollWheelZoom
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
      />
      <Marker position={[shop.lat, shop.lng]} icon={shopIcon} zIndexOffset={-1000}>
        <Popup>
          <div className="font-semibold">{shop.name}</div>
          <div className="text-xs text-muted-foreground">Your shop</div>
        </Popup>
      </Marker>
      {located.map((rider) => (
        <RiderMarker
          key={rider.riderId}
          rider={rider}
          selected={rider.riderId === selectedId}
          onSelect={onSelect}
          register={register}
        />
      ))}
      {route ? <RouteLayer route={route} /> : null}
      <FitOnce points={points} />
      <FocusSelected
        rider={located.find((r) => r.riderId === selectedId)}
        focusKey={focusKey}
        markers={markers}
      />
    </MapContainer>
  );
}
