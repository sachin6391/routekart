import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, font, GAP, RADIUS, TOUCH } from '@/lib/theme';
import { BigButton } from './big-button';

const REASONS = [
  { key: 'not_available', label: 'Customer not available', hint: 'Customer nahi mila' },
  { key: 'wrong_address', label: 'Wrong address', hint: 'Galat address' },
  { key: 'refused', label: 'Customer refused', hint: 'Customer ne mana kiya' },
  { key: 'other', label: 'Other', hint: 'Kuch aur' },
] as const;

type ReasonKey = (typeof REASONS)[number]['key'];

interface FailReasonModalProps {
  visible: boolean;
  onCancel: () => void;
  /** Called with the note to save on the order, e.g. "Wrong address". */
  onConfirm: (note: string) => void;
}

/** Asking for the reason is also the confirmation step for marking an order Failed. */
export function FailReasonModal({ visible, onCancel, onConfirm }: FailReasonModalProps) {
  const [reason, setReason] = useState<ReasonKey | null>(null);
  const [other, setOther] = useState('');

  const close = () => {
    setReason(null);
    setOther('');
    onCancel();
  };

  const note = buildNote(reason, other);

  const confirm = () => {
    if (!note) return;
    setReason(null);
    setOther('');
    onConfirm(note);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <View style={styles.backdrop}>
        <ScrollView
          style={styles.sheet}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.title}>Why did it fail?{'\n'}Kyun nahi hua?</Text>
          {REASONS.map((r) => (
            <Pressable
              key={r.key}
              accessibilityRole="radio"
              accessibilityState={{ checked: reason === r.key }}
              onPress={() => setReason(r.key)}
              style={[styles.option, reason === r.key && styles.optionOn]}
            >
              <Text style={styles.optionText}>
                {reason === r.key ? '◉ ' : '○ '}
                {r.label}
              </Text>
              <Text style={styles.optionHint}>{r.hint}</Text>
            </Pressable>
          ))}
          {reason === 'other' ? (
            <TextInput
              style={styles.input}
              placeholder="Write the reason / Wajah likho"
              placeholderTextColor={colors.muted}
              value={other}
              onChangeText={setOther}
              maxLength={200}
              autoFocus
              multiline
            />
          ) : null}
          <BigButton
            label="Mark as failed"
            hint="Failed kar do"
            variant="danger"
            disabled={!note}
            onPress={confirm}
          />
          <BigButton label="Go back" hint="Wapas jao" variant="neutral" onPress={close} />
        </ScrollView>
      </View>
    </Modal>
  );
}

function buildNote(reason: ReasonKey | null, other: string): string | null {
  if (!reason) return null;
  if (reason === 'other') {
    const text = other.trim();
    return text ? `Other: ${text}` : null;
  }
  return REASONS.find((r) => r.key === reason)?.label ?? null;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
  },
  content: { padding: 20, gap: GAP, paddingBottom: 36 },
  title: { fontSize: font.title, fontWeight: '800', color: colors.text },
  option: {
    minHeight: TOUCH,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: RADIUS,
    paddingHorizontal: 16,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  optionOn: { borderColor: colors.danger, backgroundColor: '#FEF2F2' },
  optionText: { fontSize: font.body, fontWeight: '700', color: colors.text },
  optionHint: { fontSize: font.small, color: colors.muted, marginLeft: 22 },
  input: {
    minHeight: TOUCH * 1.5,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: RADIUS,
    padding: 12,
    fontSize: font.body,
    color: colors.text,
    textAlignVertical: 'top',
  },
});
