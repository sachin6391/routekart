import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font, RADIUS, TOUCH } from '@/lib/theme';

type Variant = 'primary' | 'success' | 'danger' | 'neutral';

interface BigButtonProps {
  /** What the button does, e.g. "Picked up". */
  label: string;
  /** Smaller text under the label, e.g. "Opens Google Maps". */
  hint?: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
}

const BG: Record<Variant, string> = {
  primary: colors.primary,
  success: colors.success,
  danger: colors.danger,
  neutral: colors.card,
};

export function BigButton({
  label,
  hint,
  onPress,
  variant = 'primary',
  disabled,
  loading,
}: BigButtonProps) {
  const textColor = variant === 'neutral' ? colors.text : colors.primaryText;
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: BG[variant] },
        variant === 'neutral' && styles.outlined,
        pressed && styles.pressed,
        inactive && styles.disabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="large" />
      ) : (
        <View style={styles.center}>
          <Text style={[styles.label, { color: textColor }]}>{label}</Text>
          {hint ? <Text style={[styles.hint, { color: textColor }]}>{hint}</Text> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH + 8,
    borderRadius: RADIUS,
    paddingHorizontal: 20,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  outlined: { borderWidth: 2, borderColor: colors.border },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.45 },
  center: { alignItems: 'center' },
  label: { fontSize: font.button, fontWeight: '800' },
  hint: { fontSize: font.small, fontWeight: '600', marginTop: 2 },
});
