import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BigButton } from '@/components/big-button';
import { OTP_LENGTH, OtpInput } from '@/components/otp-input';
import { ErrorBox, ErrorState, Loading } from '@/components/states';
import { OFFLINE_ACTION_MESSAGE, useIsOnline } from '@/hooks/use-online';
import { useDeliver, useOrder, type DeliverResponse } from '@/hooks/use-orders';
import { ApiError, errorMessage } from '@/lib/api-error';
import { formatPaise } from '@/lib/format';
import { compressPhoto, takePhoto, uploadProofPhoto } from '@/lib/proof/photo';
import { currentPosition } from '@/lib/proof/position';
import { colors, font, GAP, RADIUS, TOUCH } from '@/lib/theme';
import type { Order } from '@/lib/types';
import { useCurrentUser } from '@/providers/auth-provider';

/**
 * Delivery screen: the proof that the customer got the order. The OTP from the customer's SMS
 * by default; a camera photo and a note if the customer has no OTP (when the shop allows it).
 * COD orders also need "Cash collected" ticked. The rider's location is sent with the proof.
 */

type Proof = { method: 'otp'; otp: string } | { method: 'photo'; photoUrl: string; note: string };

export default function DeliverScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: order, isPending, isError, error, refetch } = useOrder(id);
  const [result, setResult] = useState<DeliverResponse | null>(null);

  if (result) return <Success result={result} />;
  if (isPending) return <Loading />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (order.status !== 'OUT_FOR_DELIVERY') return <NotOutForDelivery />;
  return <DeliverForm order={order} onDelivered={setResult} />;
}

function DeliverForm({
  order,
  onDelivered,
}: {
  order: Order;
  onDelivered: (r: DeliverResponse) => void;
}) {
  const { business } = useCurrentUser();
  const photoAllowed = business.settings?.allowPhotoProof ?? true;
  const online = useIsOnline();
  const deliver = useDeliver(order.id);
  const [mode, setMode] = useState<'otp' | 'photo'>('otp');
  const [cash, setCash] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const cod = order.paymentMode === 'COD';
  const ready = online && (!cod || cash);

  const submit = async (proof: Proof) => {
    if (!online) return Alert.alert('No internet / Internet nahi hai', OFFLINE_ACTION_MESSAGE);
    setLocationError(null);
    setLocating(true);
    let position;
    try {
      position = await currentPosition();
    } catch (err) {
      setLocationError(errorMessage(err));
      return;
    } finally {
      setLocating(false);
    }
    deliver.mutate(
      { ...proof, ...position, codCollected: cod ? cash : undefined },
      { onSuccess: onDelivered },
    );
  };

  const busy = locating || deliver.isPending;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen options={{ title: `Deliver #${order.orderNo}` }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.customer}>{order.customer.name}</Text>
        {cod ? (
          <CashCard amount={order.amount} checked={cash} onToggle={() => setCash((c) => !c)} />
        ) : (
          <Text style={styles.prepaid}>Prepaid: do not collect money{'\n'}Paisa mat lena</Text>
        )}

        {mode === 'otp' ? (
          <OtpForm
            key="otp"
            ready={ready}
            busy={busy}
            locating={locating}
            error={deliver.error}
            onSubmit={(otp) => void submit({ method: 'otp', otp })}
          />
        ) : (
          <PhotoForm
            key="photo"
            ready={ready}
            busy={busy}
            locating={locating}
            error={deliver.error}
            onSubmit={(photoUrl, note) => void submit({ method: 'photo', photoUrl, note })}
          />
        )}

        {locationError ? <ErrorBox message={locationError} /> : null}
        {!online ? <Text style={styles.offline}>{OFFLINE_ACTION_MESSAGE}</Text> : null}
        {cod && !cash ? (
          <Text style={styles.hint}>
            Tick “Cash collected” first. / Pehle “Cash le liya” tick karo.
          </Text>
        ) : null}

        {photoAllowed ? (
          <Pressable
            accessibilityRole="button"
            style={styles.link}
            disabled={busy}
            onPress={() => {
              deliver.reset();
              setMode(mode === 'otp' ? 'photo' : 'otp');
            }}
          >
            <Text style={styles.linkText}>
              {mode === 'otp'
                ? 'Customer has no OTP? / OTP nahi hai?'
                : 'Use the OTP instead / OTP se karo'}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function CashCard({
  amount,
  checked,
  onToggle,
}: {
  amount: number;
  checked: boolean;
  onToggle: () => void;
}) {
  const rupees = formatPaise(amount);
  return (
    <View style={styles.cash}>
      <Text style={styles.cashTitle}>
        Collect {rupees}
        {'\n'}
        {rupees} lena hai
      </Text>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={onToggle}
        style={styles.checkRow}
      >
        <View style={[styles.checkbox, checked && styles.checkboxOn]}>
          {checked ? <Text style={styles.tick}>✓</Text> : null}
        </View>
        <Text style={styles.checkLabel}>Cash collected / Cash le liya</Text>
      </Pressable>
    </View>
  );
}

/** Messages for the OTP errors the API sends (wrong OTP with attempts left, locked). */
function otpErrorMessage(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof ApiError && error.code === 'WRONG_OTP')
    return `${error.message}\nGalat OTP. Customer se dobara poochho.`;
  if (error instanceof ApiError && error.code === 'OTP_LOCKED')
    return `${error.message}\nBahut baar galat OTP. Thodi der baad try karo ya dukaan ko call karo.`;
  return errorMessage(error);
}

function OtpForm({
  ready,
  busy,
  locating,
  error,
  onSubmit,
}: {
  ready: boolean;
  busy: boolean;
  locating: boolean;
  error: unknown;
  onSubmit: (otp: string) => void;
}) {
  const [otp, setOtp] = useState('');
  const [lastError, setLastError] = useState<unknown>(null);
  // A new wrong-OTP answer empties the boxes, so the rider can type the next try.
  if (error !== lastError) {
    setLastError(error);
    if (error instanceof ApiError && error.code === 'WRONG_OTP') setOtp('');
  }
  const locked = error instanceof ApiError && error.code === 'OTP_LOCKED';
  const message = otpErrorMessage(error);

  return (
    <View style={styles.section}>
      <Text style={styles.label}>Ask the customer for the OTP{'\n'}Customer se OTP poochho</Text>
      <OtpInput value={otp} onChange={setOtp} disabled={busy || locked} hasError={!!message} />
      {message ? <ErrorBox message={message} /> : null}
      <BigButton
        label={locating ? 'Getting location…' : 'Deliver'}
        hint={locating ? 'Location le rahe hain…' : 'Deliver karo'}
        variant="success"
        loading={busy}
        disabled={!ready || locked || otp.length !== OTP_LENGTH}
        onPress={() => onSubmit(otp)}
      />
    </View>
  );
}

type Upload =
  | { state: 'none' }
  | { state: 'working'; uri: string; progress: number }
  | { state: 'done'; uri: string; url: string }
  | { state: 'failed'; uri: string; message: string };

function PhotoForm({
  ready,
  busy,
  locating,
  error,
  onSubmit,
}: {
  ready: boolean;
  busy: boolean;
  locating: boolean;
  error: unknown;
  onSubmit: (photoUrl: string, note: string) => void;
}) {
  const [upload, setUpload] = useState<Upload>({ state: 'none' });
  const [note, setNote] = useState('');

  const start = async (uri: string) => {
    setUpload({ state: 'working', uri, progress: 0 });
    try {
      const url = await uploadProofPhoto(uri, (progress) =>
        setUpload({ state: 'working', uri, progress }),
      );
      setUpload({ state: 'done', uri, url });
    } catch (err) {
      setUpload({ state: 'failed', uri, message: errorMessage(err) });
    }
  };

  const capture = async () => {
    const shot = await takePhoto();
    if (shot.kind === 'no-permission') {
      Alert.alert(
        'Camera not allowed / Camera ki permission nahi',
        'Allow the camera for RouteKart in phone Settings.\nSettings mein camera allow karo.',
      );
      return;
    }
    if (shot.kind === 'cancelled') return;
    try {
      void start(await compressPhoto(shot.uri, shot.width));
    } catch (err) {
      setUpload({ state: 'failed', uri: shot.uri, message: errorMessage(err) });
    }
  };

  const uploading = upload.state === 'working';
  const noteOk = note.trim().length >= 3;

  return (
    <View style={styles.section}>
      <Text style={styles.label}>Take a photo of the delivery{'\n'}Delivery ki photo lo</Text>
      {upload.state === 'none' ? (
        <BigButton label="📷 Take photo" hint="Photo lo" onPress={() => void capture()} />
      ) : (
        <View style={styles.photoBox}>
          <Image source={{ uri: upload.uri }} style={styles.photo} resizeMode="cover" />
          {uploading ? (
            <View style={styles.progressRow}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.body}>
                Uploading {Math.round(upload.progress * 100)}% / Upload ho raha hai
              </Text>
            </View>
          ) : null}
          {uploading ? (
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${upload.progress * 100}%` }]} />
            </View>
          ) : null}
          {upload.state === 'done' ? (
            <Text style={styles.ok}>✓ Photo uploaded / Ho gaya</Text>
          ) : null}
          {upload.state === 'failed' ? <ErrorBox message={upload.message} /> : null}
          <View style={styles.buttonRow}>
            {upload.state === 'failed' ? (
              <View style={styles.flex}>
                <BigButton label="Try again" hint="Dobara" onPress={() => void start(upload.uri)} />
              </View>
            ) : null}
            <View style={styles.flex}>
              <BigButton
                label="Retake"
                hint="Nayi photo"
                variant="neutral"
                disabled={uploading || busy}
                onPress={() => void capture()}
              />
            </View>
          </View>
        </View>
      )}

      <Text style={styles.label}>What happened? / Kya hua?</Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="e.g. Customer not answering, left with guard"
        placeholderTextColor={colors.muted}
        multiline
        maxLength={500}
        style={styles.note}
        editable={!busy}
      />
      {error ? <ErrorBox message={errorMessage(error)} /> : null}
      <BigButton
        label={locating ? 'Getting location…' : 'Deliver'}
        hint={locating ? 'Location le rahe hain…' : 'Deliver karo'}
        variant="success"
        loading={busy}
        disabled={!ready || upload.state !== 'done' || !noteOk}
        onPress={() => upload.state === 'done' && onSubmit(upload.url, note.trim())}
      />
    </View>
  );
}

function Success({ result }: { result: DeliverResponse }) {
  return (
    <View style={styles.center}>
      <Stack.Screen options={{ title: 'Delivered', headerBackVisible: false }} />
      <View style={styles.bigTick}>
        <Text style={styles.bigTickText}>✓</Text>
      </View>
      <Text style={styles.doneTitle}>Delivered!{'\n'}De diya!</Text>
      <Text style={styles.body}>Order #{result.order.orderNo}</Text>
      {result.farDelivery ? (
        <View style={styles.warning}>
          <Text style={styles.warningText}>
            You were {result.distanceMeters} m from the customer’s location. The shop will see this.
            {'\n'}Aap customer ki location se {result.distanceMeters} m door the.
          </Text>
        </View>
      ) : null}
      <View style={styles.fullWidth}>
        <BigButton label="Next order" hint="Agla order" onPress={() => router.dismissTo('/')} />
      </View>
    </View>
  );
}

function NotOutForDelivery() {
  return (
    <View style={styles.center}>
      <Text style={styles.doneTitle}>Not out for delivery{'\n'}Abhi deliver nahi kar sakte</Text>
      <Text style={styles.body}>Mark the order “Out for delivery” first.</Text>
      <View style={styles.fullWidth}>
        <BigButton label="Back" hint="Wapas" variant="neutral" onPress={() => router.back()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, gap: GAP, paddingBottom: 48 },
  center: { flex: 1, padding: 24, gap: GAP, alignItems: 'center', justifyContent: 'center' },
  fullWidth: { alignSelf: 'stretch' },
  customer: { fontSize: font.title, fontWeight: '900', color: colors.text },
  section: { gap: 12 },
  label: { fontSize: font.body, fontWeight: '800', color: colors.text, textAlign: 'center' },
  body: { fontSize: font.body, color: colors.text, textAlign: 'center' },
  hint: { fontSize: font.small, color: colors.warning, fontWeight: '700', textAlign: 'center' },
  offline: { fontSize: font.body, color: colors.danger, fontWeight: '700', textAlign: 'center' },
  prepaid: {
    fontSize: font.title,
    fontWeight: '800',
    color: colors.success,
    backgroundColor: '#DCFCE7',
    textAlign: 'center',
    padding: 14,
    borderRadius: RADIUS,
  },
  cash: {
    backgroundColor: colors.codBg,
    borderRadius: RADIUS,
    padding: 16,
    gap: 12,
    borderWidth: 3,
    borderColor: colors.codText,
  },
  cashTitle: { fontSize: font.big, fontWeight: '900', color: colors.codText, textAlign: 'center' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: TOUCH },
  checkbox: {
    width: 40,
    height: 40,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: colors.codText,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.success, borderColor: colors.success },
  tick: { color: colors.primaryText, fontSize: 26, fontWeight: '900' },
  checkLabel: { fontSize: font.button, fontWeight: '800', color: colors.codText, flex: 1 },
  link: { minHeight: TOUCH, justifyContent: 'center', alignItems: 'center' },
  linkText: {
    fontSize: font.body,
    fontWeight: '800',
    color: colors.primary,
    textDecorationLine: 'underline',
  },
  photoBox: { gap: 10 },
  photo: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: RADIUS,
    backgroundColor: colors.border,
  },
  progressRow: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  progressFill: { height: 10, backgroundColor: colors.primary },
  ok: { fontSize: font.body, fontWeight: '800', color: colors.success, textAlign: 'center' },
  buttonRow: { flexDirection: 'row', gap: 10 },
  note: {
    minHeight: 96,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: RADIUS,
    backgroundColor: colors.card,
    padding: 12,
    fontSize: font.body,
    color: colors.text,
    textAlignVertical: 'top',
  },
  bigTick: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigTickText: { color: colors.primaryText, fontSize: 72, fontWeight: '900' },
  doneTitle: { fontSize: font.big, fontWeight: '900', color: colors.text, textAlign: 'center' },
  warning: {
    backgroundColor: colors.warningBg,
    borderRadius: RADIUS,
    padding: 14,
    borderWidth: 2,
    borderColor: colors.warning,
  },
  warningText: { fontSize: font.body, color: colors.warning, fontWeight: '700' },
});
