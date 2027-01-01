import { useState, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors, font, RADIUS, TOUCH } from '@/lib/theme';

export type TextFieldRef = ComponentRef<typeof TextInput>;

interface TextFieldProps extends Omit<TextInputProps, 'style' | 'secureTextEntry' | 'ref'> {
  label: string;
  /** Hides the text and adds a Show / Hide button. */
  password?: boolean;
  ref?: Ref<TextFieldRef>;
}

/** A labelled input with a clear focus border; passwords can be shown while typing. */
export function TextField({ label, password, ref, onFocus, onBlur, ...input }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.box, focused && styles.boxFocused]}>
        <TextInput
          {...input}
          ref={ref}
          accessibilityLabel={label}
          style={styles.input}
          placeholderTextColor={colors.muted}
          secureTextEntry={password && !visible}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
        />
        {password ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            onPress={() => setVisible((v) => !v)}
            style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
          >
            <Text style={styles.toggleText}>{visible ? 'Hide' : 'Show'}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: font.body, fontWeight: '700', color: colors.text },
  box: {
    flexDirection: 'row',
    minHeight: TOUCH,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: RADIUS,
    backgroundColor: colors.card,
  },
  boxFocused: { borderColor: colors.primary },
  input: { flex: 1, paddingHorizontal: 16, fontSize: font.title, color: colors.text },
  toggle: { minWidth: 84, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  toggleText: { fontSize: font.body, fontWeight: '800', color: colors.primary },
  pressed: { opacity: 0.6 },
});
