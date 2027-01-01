import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton } from '@/components/big-button';
import { ErrorBox } from '@/components/states';
import { OFFLINE_ACTION_MESSAGE, useIsOnline } from '@/hooks/use-online';
import { errorMessage } from '@/lib/api-error';
import { colors, font, GAP, RADIUS, TOUCH } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';

export default function LoginScreen() {
  const { state, login } = useAuth();
  const online = useIsOnline();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const notice = state.status === 'signedOut' ? state.notice : undefined;

  const submit = async () => {
    if (!online) {
      setError(OFFLINE_ACTION_MESSAGE);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await login(phone, password);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.brand}>RouteKart Rider</Text>
          <Text style={styles.subtitle}>
            Log in with the phone and password your shop gave you.
          </Text>
          <Text style={styles.subtitle}>
            Dukaan ne jo phone aur password diya, usse login karo.
          </Text>

          {notice && !error ? <ErrorBox message={notice} /> : null}

          <View style={styles.field}>
            <Text style={styles.label}>Phone number / Phone number</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              placeholder="98XXXXXXXX"
              placeholderTextColor={colors.muted}
              maxLength={20}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Password / Password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="password"
              textContentType="password"
              onSubmitEditing={submit}
              returnKeyType="go"
            />
          </View>

          {error ? <ErrorBox message={error} /> : null}

          <BigButton
            label="Log in"
            hint="Login karo"
            onPress={submit}
            loading={busy}
            disabled={!phone.trim() || !password}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { padding: 24, gap: GAP, flexGrow: 1, justifyContent: 'center' },
  brand: { fontSize: font.big + 4, fontWeight: '900', color: colors.primary, textAlign: 'center' },
  subtitle: { fontSize: font.body, color: colors.muted, textAlign: 'center' },
  field: { gap: 6 },
  label: { fontSize: font.body, fontWeight: '700', color: colors.text },
  input: {
    minHeight: TOUCH,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: RADIUS,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    fontSize: font.title,
    color: colors.text,
  },
});
