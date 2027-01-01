'use client';

import { SOCKET_EVENTS, type RiderLive, type RiderLiveUpdate } from '@routekart/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { apiFetch } from '@/lib/api-client';
import { acquireSocket, getSocketState, releaseSocket, subscribeSocketState } from '@/lib/socket';

export const liveRidersKey = ['riders', 'live'] as const;

/** Applies a socket update to the list. A null location in the update keeps the old one. */
function mergeUpdate(list: RiderLive[], update: RiderLiveUpdate): RiderLive[] {
  return list.map((rider) =>
    rider.riderId === update.riderId
      ? {
          ...rider,
          ...update,
          lat: update.lat ?? rider.lat,
          lng: update.lng ?? rider.lng,
          speed: update.speed ?? rider.speed,
          battery: update.battery ?? rider.battery,
          recordedAt: update.recordedAt ?? rider.recordedAt,
        }
      : rider,
  );
}

/**
 * Riders with their latest location: GET /riders/live first, then live updates from the
 * socket. Refetched every minute (active order counts) and after every reconnect (missed pings).
 */
export function useLiveRiders() {
  const qc = useQueryClient();

  useEffect(() => {
    const socket = acquireSocket();
    const onUpdate = (update: RiderLiveUpdate) => {
      const list = qc.getQueryData<RiderLive[]>(liveRidersKey);
      if (!list) return;
      if (!list.some((r) => r.riderId === update.riderId)) {
        void qc.invalidateQueries({ queryKey: liveRidersKey }); // a rider we have not loaded yet
        return;
      }
      qc.setQueryData(liveRidersKey, mergeUpdate(list, update));
    };
    const onConnect = () => void qc.invalidateQueries({ queryKey: liveRidersKey });
    socket.on(SOCKET_EVENTS.BUSINESS_RIDER_UPDATE, onUpdate);
    socket.on('connect', onConnect);
    return () => {
      socket.off(SOCKET_EVENTS.BUSINESS_RIDER_UPDATE, onUpdate);
      socket.off('connect', onConnect);
      releaseSocket();
    };
  }, [qc]);

  return useQuery({
    queryKey: liveRidersKey,
    queryFn: async () => (await apiFetch<{ items: RiderLive[] }>('/riders/live')).items,
    refetchInterval: 60_000,
  });
}

export function useSocketState() {
  return useSyncExternalStore(subscribeSocketState, getSocketState, () => 'idle' as const);
}

/** The current time, updated every `ms`, for "last seen 20 s ago". */
export function useNow(ms = 1000): number {
  return useSyncExternalStore(
    (onChange) => {
      const id = setInterval(onChange, ms);
      return () => clearInterval(id);
    },
    () => Math.floor(Date.now() / ms) * ms,
    () => 0,
  );
}
