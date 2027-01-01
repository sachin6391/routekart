import { canTransition } from '@routekart/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BigButton } from '@/components/big-button';
import { FailReasonModal } from '@/components/fail-reason-modal';
import { CodBadge, StatusBadge } from '@/components/status-badge';
import { ErrorBox, ErrorState, Loading } from '@/components/states';
import { OFFLINE_ACTION_MESSAGE, useIsOnline } from '@/hooks/use-online';
import { useChangeStatus, useOrder } from '@/hooks/use-orders';
import { errorMessage } from '@/lib/api-error';
import { formatDateTime, formatPaise } from '@/lib/format';
import { colors, font, GAP, RADIUS } from '@/lib/theme';
import { RIDER_ACTIONS, type Order, type OrderStatus } from '@/lib/types';

type Variant = 'primary' | 'success' | 'danger';

const ACTION: Record<string, { label: string; hint: string; variant: Variant }> = {
  PICKED_UP: { label: 'Picked up', hint: 'Utha liya', variant: 'primary' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', hint: 'Nikal gaya', variant: 'primary' },
  FAILED: { label: 'Failed', hint: 'Nahi hua', variant: 'danger' },
};

/** Buttons come from the shared state machine, limited to what a rider may set. */
const nextActions = (status: OrderStatus) =>
  RIDER_ACTIONS.filter((to) => canTransition(status, to));

export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: order, isPending, isError, error, refetch, isRefetching } = useOrder(id);

  if (isPending) return <Loading />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;

  return (
    <>
      <Stack.Screen options={{ title: `Order #${order.orderNo}` }} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
        }
      >
        <StatusBadge status={order.status} />
        {order.paymentMode === 'COD' ? (
          <CodBadge amount={formatPaise(order.amount)} big />
        ) : (
          <Text style={styles.prepaid}>
            Prepaid: do not collect money{'\n'}Paisa pehle mil gaya, mat lena
          </Text>
        )}
        <CustomerCard order={order} />
        <ItemsCard order={order} />
        <FailureNote order={order} />
        <Actions order={order} />
      </ScrollView>
    </>
  );
}

function CustomerCard({ order }: { order: Order }) {
  const { customer } = order;
  const call = () => void openUrl(`tel:${customer.phone}`);
  const map = () => void openUrl(mapsUrl(order));
  return (
    <View style={styles.card}>
      <Text style={styles.label}>Customer / Grahak</Text>
      <Text style={styles.name}>{customer.name}</Text>
      <Text style={styles.body}>{customer.phone}</Text>
      <Text style={styles.label}>Address / Pata</Text>
      <Text style={styles.body}>{customer.address}</Text>
      <View style={styles.buttons}>
        <BigButton
          label="📞 Call customer"
          hint="Customer ko call karo"
          variant="neutral"
          onPress={call}
        />
        <BigButton
          label="🗺️ Open in Google Maps"
          hint="Map mein dekho"
          variant="neutral"
          onPress={map}
        />
      </View>
    </View>
  );
}

function ItemsCard({ order }: { order: Order }) {
  return (
    <View style={styles.card}>
      <Text style={styles.label}>Items / Saamaan</Text>
      {order.items.map((item, i) => (
        <View key={`${item.name}-${i}`} style={styles.itemRow}>
          <Text style={[styles.body, styles.flex]}>
            {item.qty} × {item.name}
          </Text>
          <Text style={styles.body}>{formatPaise(item.qty * item.price)}</Text>
        </View>
      ))}
      <View style={[styles.itemRow, styles.total]}>
        <Text style={styles.totalText}>Total / Kul</Text>
        <Text style={styles.totalText}>{formatPaise(order.amount)}</Text>
      </View>
      <Text style={styles.muted}>Created {formatDateTime(order.createdAt)}</Text>
    </View>
  );
}

function FailureNote({ order }: { order: Order }) {
  if (order.status !== 'FAILED') return null;
  const note = [...order.statusHistory].reverse().find((h) => h.to === 'FAILED')?.note;
  if (!note) return null;
  return <ErrorBox message={`Reason / Wajah: ${note}`} />;
}

function Actions({ order }: { order: Order }) {
  const online = useIsOnline();
  const change = useChangeStatus(order.id);
  const [failOpen, setFailOpen] = useState(false);
  const [pending, setPending] = useState<OrderStatus | null>(null);
  const actions = nextActions(order.status);

  if (order.status === 'CANCELLED') {
    return (
      <ErrorBox
        message={
          'This order was cancelled by the shop. Do not deliver it.\nYe order cancel ho gaya hai.'
        }
      />
    );
  }
  const canDeliver = canTransition(order.status, 'DELIVERED');
  if (actions.length === 0 && !canDeliver) return null;

  const send = (to: OrderStatus, note?: string) => {
    setPending(to);
    change.mutate({ to, note }, { onSettled: () => setPending(null) });
  };

  const press = (to: OrderStatus) => {
    if (!online) {
      Alert.alert('No internet / Internet nahi hai', OFFLINE_ACTION_MESSAGE);
      return;
    }
    if (to === 'FAILED') setFailOpen(true);
    else send(to);
  };

  return (
    <View style={styles.actions}>
      <Text style={styles.label}>Update / Status badlo</Text>
      {change.isError ? <ErrorBox message={errorMessage(change.error)} /> : null}
      {canDeliver ? (
        <BigButton
          label="Deliver"
          hint="Deliver karo"
          variant="success"
          disabled={change.isPending || !online}
          onPress={() => router.push({ pathname: '/deliver/[id]', params: { id: order.id } })}
        />
      ) : null}
      {actions.map((to) => {
        const a = ACTION[to];
        if (!a) return null;
        return (
          <BigButton
            key={to}
            label={a.label}
            hint={a.hint}
            variant={a.variant}
            onPress={() => press(to)}
            loading={pending === to}
            disabled={change.isPending || !online}
          />
        );
      })}
      {!online ? <Text style={styles.offline}>{OFFLINE_ACTION_MESSAGE}</Text> : null}
      <FailReasonModal
        visible={failOpen}
        onCancel={() => setFailOpen(false)}
        onConfirm={(note) => {
          setFailOpen(false);
          send('FAILED', note);
        }}
      />
    </View>
  );
}

/** Google Maps by the saved pin ([lng, lat]); by the address text if there is no pin. */
function mapsUrl(order: Order): string {
  const coords = order.customer.location?.coordinates;
  const query = coords ? `${coords[1]},${coords[0]}` : order.customer.address;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

async function openUrl(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Could not open / Khul nahi raha', url);
  }
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: GAP, paddingBottom: 48 },
  card: {
    backgroundColor: colors.card,
    borderRadius: RADIUS,
    borderWidth: 2,
    borderColor: colors.border,
    padding: 16,
    gap: 6,
  },
  label: { fontSize: font.small, fontWeight: '700', color: colors.muted, marginTop: 4 },
  name: { fontSize: font.big, fontWeight: '900', color: colors.text },
  body: { fontSize: font.body, color: colors.text },
  muted: { fontSize: font.small, color: colors.muted, marginTop: 6 },
  flex: { flex: 1 },
  buttons: { gap: 10, marginTop: 10 },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', gap: GAP },
  total: { borderTopWidth: 2, borderTopColor: colors.border, paddingTop: 8, marginTop: 4 },
  totalText: { fontSize: font.title, fontWeight: '800', color: colors.text },
  prepaid: {
    fontSize: font.title,
    fontWeight: '800',
    color: colors.success,
    backgroundColor: '#DCFCE7',
    textAlign: 'center',
    padding: 14,
    borderRadius: RADIUS,
  },
  actions: { gap: 12, marginTop: 8 },
  offline: { fontSize: font.body, color: colors.danger, fontWeight: '700', textAlign: 'center' },
});
