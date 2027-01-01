'use client';

import {
  isFinalStatus,
  TRACK_EVENTS,
  TRACK_NAMESPACE,
  type PublicTracking,
  type TrackLocationUpdate,
} from '@routekart/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { publicApiUrl } from '@/lib/env';

/** Thrown for a 404: the link is wrong or the order no longer exists. Never retried. */
export class TrackingNotFoundError extends Error {
  constructor() {
    super('This tracking link is not valid.');
    this.name = 'TrackingNotFoundError';
  }
}

/** Without a live socket, the page asks again this often. */
const POLL_MS = 20_000;

const trackingKey = (token: string) => ['track', token] as const;

/** GET /track/:token without login (plain fetch: no tokens, no refresh). */
async function fetchTracking(token: string): Promise<PublicTracking> {
  const res = await fetch(`${publicApiUrl()}/track/${encodeURIComponent(token)}`, {
    cache: 'no-store',
  });
  if (res.status === 404) throw new TrackingNotFoundError();
  if (!res.ok) throw new Error('Could not load the order. Check your internet and try again.');
  return (await res.json()) as PublicTracking;
}

/** Moves the rider: a location update only counts while the order is on the way. */
function applyLocation(data: PublicTracking, update: TrackLocationUpdate): PublicTracking {
  if (data.status !== 'OUT_FOR_DELIVERY') return data;
  const { eta, ...point } = update;
  return { ...data, riderLocation: point, eta };
}

/**
 * The live socket for one tracking page (namespace /track, the token is the key). It gets a
 * full snapshot on connect and on every status change, and rider moves in between. The server
 * disconnects it once the order is final.
 */
function useTrackingSocket(token: string, enabled: boolean): boolean {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const socket = io(`${publicApiUrl()}${TRACK_NAMESPACE}`, {
      transports: ['websocket'],
      auth: { token },
    });
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on(TRACK_EVENTS.STATUS, (snapshot: PublicTracking) =>
      qc.setQueryData(trackingKey(token), snapshot),
    );
    socket.on(TRACK_EVENTS.LOCATION, (update: TrackLocationUpdate) =>
      qc.setQueryData<PublicTracking>(trackingKey(token), (old) =>
        old ? applyLocation(old, update) : old,
      ),
    );
    return () => {
      socket.disconnect();
      setConnected(false);
    };
  }, [qc, token, enabled]);

  return connected;
}

export function useTracking(token: string, initialData: PublicTracking | null) {
  const query = useQuery({
    queryKey: trackingKey(token),
    queryFn: () => fetchTracking(token),
    initialData: initialData ?? undefined,
    retry: (count, error) => !(error instanceof TrackingNotFoundError) && count < 2,
    refetchOnWindowFocus: true,
  });
  const final = query.data ? isFinalStatus(query.data.status) : false;
  const live = useTrackingSocket(token, !!query.data && !final);

  // Poll only while the order can still change and the socket is down.
  const { refetch } = query;
  const poll = !!query.data && !final && !live;
  useEffect(() => {
    if (!poll) return;
    const timer = setInterval(() => void refetch(), POLL_MS);
    return () => clearInterval(timer);
  }, [poll, refetch]);

  return { ...query, live };
}
