import { useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BigButton } from '@/components/big-button';
import { BrandMark } from '@/components/brand-mark';
import { ErrorBox } from '@/components/states';
import { TextField, type TextFieldRef } from '@/components/text-field';
import { useIsOnline } from '@/hooks/use-online';
import { errorMessage } from '@/lib/api-error';
import { colors, font, GAP } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';

const OFFLINE_LOGIN_MESSAGE = 'No internet. Connect to the internet to log in.';

function Header() {
  const online = useIsOnline();
  const insets = useSafeAreaInsets();
  // The offline banner above already leaves room for the status bar.
  return (
    <View style={[styles.header, { paddingTop: (online ? insets.top : 0) + 24 }]}>
      <BrandMark />
      <View>
        <Text style={styles.brand}>RouteKart Rider</Text>
        <Text style={styles.tagline}>Your deliveries for today</Text>
      </View>
    </View>
  );
}

function PasswordHelp() {
  return (
    <View style={styles.help}>
      <Text style={styles.helpTitle}>Forgot your password?</Text>
      <Text style={styles.helpText}>Ask your shop.</Text>
    </View>
  );
}

export default function LoginScreen() {
  const { state, login } = useAuth();
  const online = useIsOnline();
  const insets = useSafeAreaInsets();
  const passwordRef = useRef<TextFieldRef>(null);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const notice = state.status === 'signedOut' ? state.notice : undefined;
  const message = error ?? notice;
  const ready = phone.trim() !== '' && password !== '';

  const submit = async () => {
    if (!ready || busy) return;
    Keyboard.dismiss();
    if (!online) {
      setError(OFFLINE_LOGIN_MESSAGE);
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

  /** Typing again clears the old error. */
  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setError(null);
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        <Header />
        <View style={styles.form}>
          <View>
            <Text style={styles.title}>Log in</Text>
            <Text style={styles.subtitle}>
              Use the phone number and password your shop gave you.
            </Text>
          </View>

          {message ? <ErrorBox message={message} /> : null}

          <TextField
            label="Phone number"
            value={phone}
            onChangeText={edit(setPhone)}
            editable={!busy}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            placeholder="98XXXXXXXX"
            maxLength={20}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <TextField
            ref={passwordRef}
            password
            label="Password"
            value={password}
            onChangeText={edit(setPassword)}
            editable={!busy}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
          />

          <BigButton label="Log in" onPress={submit} loading={busy} disabled={!ready} />
          <PasswordHelp />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { backgroundColor: colors.primary, paddingHorizontal: 24, paddingBottom: 28, gap: 16 },
  brand: { fontSize: font.big, fontWeight: '900', color: colors.primaryText },
  tagline: { fontSize: font.body, fontWeight: '600', color: colors.primaryText },
  form: { padding: 24, gap: GAP },
  title: { fontSize: font.title, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: font.body, color: colors.muted, marginTop: 4 },
  help: { alignItems: 'center', gap: 2, paddingTop: 4 },
  helpTitle: { fontSize: font.small, fontWeight: '700', color: colors.text, textAlign: 'center' },
  helpText: { fontSize: font.small, color: colors.muted, textAlign: 'center' },
});
