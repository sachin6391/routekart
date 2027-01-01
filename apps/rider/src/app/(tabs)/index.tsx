import type { RiderRoute, RouteStop } from '@routekart/shared';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { BigButton } from '@/components/big-button';
import { DutyCard } from '@/components/duty-card';
import { CodBadge, StatusBadge } from '@/components/status-badge';
import { ErrorState, Loading } from '@/components/states';
import { useMyOrders } from '@/hooks/use-orders';
import { useMyRoute } from '@/hooks/use-route';
import { formatPaise, formatTime } from '@/lib/format';
import { openDirections } from '@/lib/navigate';
import { colors, font, GAP, RADIUS } from '@/lib/theme';
import type { Order, OrderStatus } from '@/lib/types';

const DONE: readonly OrderStatus[] = ['DELIVERED', 'FAILED', 'CANCELLED'];

interface Item {
  order: Order;
  /** The stop in the planned route; null when the route is not loaded (yet). */
  stop: RouteStop | null;
}

/**
 * Active orders in route order (stop 1 first), then what is done today. Orders the route does
 * not know yet (e.g. just assigned) go after the planned stops, oldest first.
 */
function buildSections(orders: Order[], route: RiderRoute | undefined) {
  const stops = new Map(route?.stops.map((s) => [s.orderId, s]));
  const active: Item[] = orders
    .filter((o) => !DONE.includes(o.status))
    .map((order) => ({ order, stop: stops.get(order.id) ?? null }))
    .sort(
      (a, b) =>
        (a.stop?.seq ?? Infinity) - (b.stop?.seq ?? Infinity) ||
        a.order.createdAt.localeCompare(b.order.createdAt),
    );
  const done: Item[] = orders
    .filter((o) => DONE.includes(o.status))
    .map((order) => ({ order, stop: null }));
  return [
    { key: 'route', title: 'Route / Raasta', data: active },
    { key: 'done', title: 'Done today / Ho gaya', data: done },
  ];
}

export default function TodayScreen() {
  const router = useRouter();
  const { data, isPending, isError, error, refetch, isRefetching, dataUpdatedAt } = useMyOrders();
  const route = useMyRoute(dataUpdatedAt);
  const sections = useMemo(() => buildSections(data ?? [], route.data), [data, route.data]);
  const next = sections[0]?.data[0];
  const reload = () => {
    void refetch();
    void route.refetch();
  };

  if (isPending || isError) {
    return (
      <View style={styles.flex}>
        <View style={styles.list}>
          <DutyCard />
        </View>
        {isPending ? <Loading /> : <ErrorState error={error} onRetry={() => void refetch()} />}
      </View>
    );
  }

  return (
    <SectionList
      sections={sections}
      keyExtractor={(item) => item.order.id}
      contentContainerStyle={styles.list}
      stickySectionHeadersEnabled={false}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={reload} />}
      renderSectionHeader={({ section }) => (
        <Text style={styles.section}>
          {section.title} ({section.data.length})
        </Text>
      )}
      renderSectionFooter={({ section }) =>
        section.data.length === 0 ? (
          <Text style={styles.empty}>Nothing here / Kuch nahi</Text>
        ) : null
      }
      renderItem={({ item }) => (
        <OrderCard
          order={item.order}
          stop={item.stop}
          onPress={() => router.push(`/order/${item.order.id}`)}
        />
      )}
      ListHeaderComponent={
        <>
          <DutyCard />
          {data.length === 0 ? (
            <Text style={styles.noOrders}>
              No orders for you yet. Pull down to refresh.{'\n'}Abhi koi order nahi. Neeche kheench
              kar refresh karo.
            </Text>
          ) : null}
          {next ? (
            <NextStop
              item={next}
              route={route.data}
              routeFailed={route.isError}
              onRetry={() => void route.refetch()}
            />
          ) : null}
        </>
      }
    />
  );
}

/** The first stop, with the Navigate button, and the route's total km and time. */
function NextStop({
  item,
  route,
  routeFailed,
  onRetry,
}: {
  item: Item;
  route: RiderRoute | undefined;
  routeFailed: boolean;
  onRetry: () => void;
}) {
  const { order, stop } = item;
  return (
    <View style={styles.next}>
      <Text style={styles.nextTitle}>
        {stop ? `Next: stop ${stop.seq} / Agla stop ${stop.seq}` : 'Next / Agla'}
      </Text>
      <Text style={styles.name}>
        #{order.orderNo} · {order.customer.name}
      </Text>
      {route && route.stops.length > 0 ? (
        <Text style={styles.summary}>
          {route.stops.length} stops · {route.totalDistanceKm} km · ~{route.totalMinutes} min
          {route.distanceSource === 'estimate' ? ' (approx / andaaza)' : ''}
        </Text>
      ) : null}
      {routeFailed ? (
        <Text style={styles.summary} onPress={onRetry}>
          Route not loaded. Tap to retry. / Route nahi aaya, dobara try karo.
        </Text>
      ) : null}
      <BigButton
        label={stop ? `Navigate to stop ${stop.seq}` : 'Navigate'}
        hint="Raasta dikhao (Google Maps)"
        onPress={() => void openDirections(order)}
      />
    </View>
  );
}

function OrderCard({
  order,
  stop,
  onPress,
}: {
  order: Order;
  stop: RouteStop | null;
  onPress: () => void;
}) {
  const done = DONE.includes(order.status);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, done && styles.cardDone, pressed && styles.pressed]}
    >
      <View style={styles.top}>
        {stop ? (
          <View style={styles.stopBadge} accessibilityLabel={`Stop ${stop.seq}`}>
            <Text style={styles.stopNo}>{stop.seq}</Text>
          </View>
        ) : null}
        <View style={styles.flex}>
          <View style={styles.row}>
            <Text style={styles.orderNo}>#{order.orderNo}</Text>
            {stop?.etaMinutes != null ? (
              <Text style={styles.eta}>~{stop.etaMinutes} min</Text>
            ) : (
              <Text style={styles.time}>{formatTime(order.createdAt)}</Text>
            )}
          </View>
          <Text style={styles.name}>{order.customer.name}</Text>
          <Text style={styles.address} numberOfLines={2}>
            {order.customer.address}
          </Text>
        </View>
      </View>
      <View style={styles.row}>
        <StatusBadge status={order.status} />
        {order.paymentMode === 'COD' ? (
          <CodBadge amount={formatPaise(order.amount)} />
        ) : (
          <Text style={styles.paid}>Paid / Paisa mil gaya</Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: 16, gap: 12, paddingBottom: 40 },
  section: { fontSize: font.title, fontWeight: '800', color: colors.text, marginTop: 12 },
  empty: { fontSize: font.body, color: colors.muted, paddingVertical: 4 },
  noOrders: {
    fontSize: font.body,
    color: colors.text,
    backgroundColor: colors.warningBg,
    padding: 16,
    borderRadius: RADIUS,
    textAlign: 'center',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: RADIUS,
    borderWidth: 2,
    borderColor: colors.border,
    padding: 16,
    gap: 6,
  },
  cardDone: { opacity: 0.75 },
  top: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  stopBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopNo: { fontSize: font.big, fontWeight: '900', color: colors.primaryText },
  eta: { fontSize: font.body, fontWeight: '800', color: colors.text },
  next: {
    backgroundColor: colors.card,
    borderRadius: RADIUS,
    borderWidth: 3,
    borderColor: colors.primary,
    padding: 16,
    gap: 8,
  },
  nextTitle: { fontSize: font.body, fontWeight: '800', color: colors.primary },
  summary: { fontSize: font.body, color: colors.muted },
  pressed: { opacity: 0.6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: GAP },
  orderNo: { fontSize: font.body, fontWeight: '800', color: colors.primary },
  time: { fontSize: font.small, color: colors.muted },
  name: { fontSize: font.title, fontWeight: '800', color: colors.text },
  address: { fontSize: font.body, color: colors.text },
  paid: { fontSize: font.small, fontWeight: '700', color: colors.success },
});
