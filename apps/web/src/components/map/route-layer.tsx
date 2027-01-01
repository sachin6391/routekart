'use client';

import type { RiderRoute } from '@routekart/shared';
import L from 'leaflet';
import { Fragment } from 'react';
import { Marker, Polyline, Tooltip } from 'react-leaflet';

/** Rendered inside the live map's MapContainer (browser only). */

function stopIcon(seq: number): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:#2563eb;color:#fff;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font:800 13px system-ui,sans-serif">${seq}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

type Located = RiderRoute['stops'][number] & { lat: number; lng: number };

/**
 * The selected rider's planned route: a dashed line from where the route starts through each
 * stop in visiting order, with numbered stops. A straight line between stops, not the roads.
 */
export function RouteLayer({ route }: { route: RiderRoute }) {
  const stops = route.stops.filter((s): s is Located => s.lat !== null && s.lng !== null);
  if (stops.length === 0) return null;
  const line: [number, number][] = [
    [route.start.lat, route.start.lng],
    ...stops.map((s): [number, number] => [s.lat, s.lng]),
  ];
  return (
    <Fragment>
      <Polyline
        positions={line}
        pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.8, dashArray: '8 8' }}
      />
      {stops.map((s) => (
        <Marker key={s.orderId} position={[s.lat, s.lng]} icon={stopIcon(s.seq)} zIndexOffset={500}>
          <Tooltip direction="top" offset={[0, -14]}>
            Stop {s.seq} · {s.orderNo}
            {s.etaMinutes !== null ? ` · ~${s.etaMinutes} min` : ''}
          </Tooltip>
        </Marker>
      ))}
    </Fragment>
  );
}
