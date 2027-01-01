import type { OrderStatus } from '@routekart/shared';
import { StyleSheet, Text } from 'react-native';
import { STATUS_COLOR, STATUS_LABEL } from '@/lib/format';
import { font } from '@/lib/theme';

export function StatusBadge({ status }: { status: OrderStatus }) {
  const { bg, text } = STATUS_COLOR[status];
  return (
    <Text style={[styles.badge, { backgroundColor: bg, color: text }]}>{STATUS_LABEL[status]}</Text>
  );
}

export function CodBadge({ amount, big }: { amount: string; big?: boolean }) {
  return (
    <Text style={[styles.cod, big && styles.codBig]}>
      {big ? `COD: Collect ${amount}\n${amount} lena hai` : `COD ${amount}`}
    </Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    fontSize: font.small,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  cod: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF08A',
    color: '#713F12',
    fontWeight: '800',
    fontSize: font.small,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  codBig: {
    alignSelf: 'stretch',
    fontSize: font.big,
    textAlign: 'center',
    paddingVertical: 16,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: '#A16207',
  },
});
