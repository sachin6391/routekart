import { useRef, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { colors, RADIUS } from '@/lib/theme';

export const OTP_LENGTH = 4;

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  hasError?: boolean;
}

/**
 * Four big boxes with the number keyboard. Typing moves to the next box, backspace on an empty
 * box goes back, and pasting a whole OTP (or an SMS autofill) fills every box.
 */
export function OtpInput({ value, onChange, disabled, hasError }: OtpInputProps) {
  const refs = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => value[i] ?? '');

  const setAt = (index: number, text: string) => {
    const typed = text.replace(/\D/g, '');
    if (typed.length > 1) {
      // Paste or autofill: spread from this box onwards.
      const next = (value.slice(0, index) + typed).slice(0, OTP_LENGTH);
      onChange(next);
      refs.current[Math.min(next.length, OTP_LENGTH - 1)]?.focus();
      return;
    }
    const next = [...digits];
    next[index] = typed;
    onChange(next.join('').slice(0, OTP_LENGTH));
    if (typed && index < OTP_LENGTH - 1) refs.current[index + 1]?.focus();
  };

  const onKey = (index: number, key: string) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus();
      const next = [...digits];
      next[index - 1] = '';
      onChange(next.join(''));
    }
  };

  return (
    <View style={styles.row} accessibilityLabel="OTP, 4 digits">
      {digits.map((digit, i) => (
        <TextInput
          key={i}
          ref={(r) => {
            refs.current[i] = r;
          }}
          value={digit}
          onChangeText={(t) => setAt(i, t)}
          onKeyPress={(e) => onKey(i, e.nativeEvent.key)}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          maxLength={i === 0 ? OTP_LENGTH : 1}
          selectTextOnFocus
          editable={!disabled}
          autoFocus={i === 0}
          accessibilityLabel={`OTP digit ${i + 1}`}
          style={[styles.box, digit ? styles.filled : null, hasError ? styles.error : null]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 14 },
  box: {
    width: 68,
    height: 80,
    borderRadius: RADIUS,
    borderWidth: 3,
    borderColor: colors.border,
    backgroundColor: colors.card,
    textAlign: 'center',
    fontSize: 36,
    fontWeight: '900',
    color: colors.text,
  },
  filled: { borderColor: colors.primary },
  error: { borderColor: colors.danger },
});
