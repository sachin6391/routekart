/**
 * Rider simulator: logs in as up to 3 existing riders, starts their duty, and sends a GPS ping
 * every few seconds as each one drives a loop around a fixed point.
 *
 *   pnpm simulate          (reads .env.simulator in the repo root; see .env.simulator.example)
 *
 * Pings go over Socket.io (rider:location). While a socket is down they are queued and sent as
 * one batch to POST /me/locations after it reconnects. Ctrl+C stops duty for every rider.
 */
import { SOCKET_EVENTS, type LocationIngestResult, type LocationPing } from '@routekart/shared';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { io, type Socket } from 'socket.io-client';

config({ path: resolve(__dirname, '..', '.env.simulator'), quiet: true });

// ---------- settings ----------

interface Credentials {
  phone: string;
  password: string;
}

function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`${name} must be a number, got "${raw}"`);
  return value;
}

function readRiders(): Credentials[] {
  const riders: Credentials[] = [];
  for (let i = 1; i <= 3; i++) {
    const phone = process.env[`SIM_RIDER_${i}_PHONE`]?.trim();
    const password = process.env[`SIM_RIDER_${i}_PASSWORD`];
    if (phone && password) riders.push({ phone, password });
  }
  return riders;
}

const API_URL = (process.env.SIM_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
// Default: Greater Noida (Pari Chowk area).
const CENTER = {
  lat: readNumber('SIM_CENTER_LAT', 28.4744),
  lng: readNumber('SIM_CENTER_LNG', 77.504),
};
const INTERVAL_MS = readNumber('SIM_INTERVAL_MS', 5000);
const TOKEN_REFRESH_MS = 10 * 60_000; // access tokens last 15 minutes

// ---------- API ----------

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

async function call<T>(path: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(API_URL + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body ?? {}),
  });
  const text = await res.text();
  const json: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message =
      (json as { error?: { message?: string } } | null)?.error?.message ?? res.statusText;
    throw new Error(`${path} failed (${res.status}): ${message}`);
  }
  return json as T;
}

// ---------- route ----------

const METRES_PER_DEG_LAT = 111_320;

/** A circular loop around CENTER; each rider gets its own radius, speed and direction. */
class Route {
  private angle: number;

  constructor(
    private readonly radiusM: number,
    readonly speedMs: number,
    private readonly direction: 1 | -1,
    startAngle: number,
  ) {
    this.angle = startAngle;
  }

  advance(seconds: number): void {
    this.angle += this.direction * ((this.speedMs * seconds) / this.radiusM);
  }

  position(): { lat: number; lng: number; heading: number } {
    const north = this.radiusM * Math.cos(this.angle);
    const east = this.radiusM * Math.sin(this.angle);
    const lat = CENTER.lat + north / METRES_PER_DEG_LAT;
    const lng = CENTER.lng + east / (METRES_PER_DEG_LAT * Math.cos((CENTER.lat * Math.PI) / 180));
    // Moving along the circle: heading is 90° off the radius.
    const heading =
      ((((Math.atan2(east, north) * 180) / Math.PI + 90 * this.direction) % 360) + 360) % 360;
    return { lat, lng, heading };
  }
}

const jitter = (metres: number): number =>
  ((Math.random() - 0.5) * 2 * metres) / METRES_PER_DEG_LAT;

// ---------- one simulated rider ----------

class SimRider {
  name = '';
  private tokens: Tokens | null = null;
  private socket: Socket | null = null;
  private queue: LocationPing[] = [];
  private battery: number;
  lastResult = '';

  constructor(
    private readonly creds: Credentials,
    private readonly route: Route,
    startBattery: number,
  ) {
    this.battery = startBattery;
  }

  async start(): Promise<void> {
    const login = await call<Tokens & { user: { name: string; role: string } }>(
      '/auth/login',
      this.creds,
    );
    if (login.user.role !== 'rider') {
      throw new Error(
        `${this.creds.phone} is a ${login.user.role}, not a rider. Use rider logins only.`,
      );
    }
    this.name = login.user.name;
    this.tokens = login;
    await call('/me/duty/start', {}, this.tokens.accessToken);
    this.connect();
  }

  private connect(): void {
    this.socket = io(API_URL, {
      transports: ['websocket'],
      auth: (cb) => cb({ token: this.tokens?.accessToken }),
    });
    this.socket.on('connect', () => void this.flushQueue());
    this.socket.on('connect_error', (err) => {
      if (err.message === 'unauthorized') void this.refreshAndReconnect();
    });
    this.socket.on('disconnect', (reason) => {
      // The API disconnects a socket whose access token has expired.
      if (reason === 'io server disconnect') void this.refreshAndReconnect();
    });
    this.socket.on(SOCKET_EVENTS.RIDER_STATUS, ({ status }: { status: string }) => {
      log(`${this.name}: status is now ${status}`);
    });
  }

  async refreshTokens(): Promise<void> {
    if (!this.tokens) return;
    this.tokens = await call<Tokens>('/auth/refresh', { refreshToken: this.tokens.refreshToken });
  }

  private async refreshAndReconnect(): Promise<void> {
    try {
      await this.refreshTokens();
      this.socket?.connect();
    } catch (err) {
      log(`${this.name}: could not refresh the session: ${(err as Error).message}`);
    }
  }

  private makePing(): LocationPing {
    const { lat, lng, heading } = this.route.position();
    this.battery = Math.max(5, this.battery - 0.05);
    return {
      lat: lat + jitter(3),
      lng: lng + jitter(3),
      speed: Math.max(0, this.route.speedMs + (Math.random() - 0.5)),
      heading: Math.round(heading),
      battery: Math.round(this.battery),
      accuracy: Math.round(4 + Math.random() * 8),
      recordedAt: new Date().toISOString(),
    };
  }

  async tick(seconds: number): Promise<void> {
    this.route.advance(seconds);
    const ping = this.makePing();
    if (!this.socket?.connected) {
      this.queue.push(ping);
      this.lastResult = `offline, ${this.queue.length} queued`;
      return;
    }
    try {
      const ack = (await this.socket
        .timeout(5000)
        .emitWithAck(SOCKET_EVENTS.RIDER_LOCATION, ping)) as
        LocationIngestResult | { error: { message: string } };
      this.lastResult =
        'error' in ack
          ? `error: ${ack.error.message}`
          : ack.accepted
            ? `ok ${(ping.speed ?? 0) * 3.6 > 0 ? Math.round((ping.speed ?? 0) * 3.6) : 0} km/h, ${ping.battery}%`
            : `ignored (${Object.keys(ack.reasons).join(', ')})`;
    } catch {
      this.queue.push(ping);
      this.lastResult = 'no answer, queued';
    }
  }

  private async flushQueue(): Promise<void> {
    if (this.queue.length === 0 || !this.tokens) return;
    const pings = this.queue.splice(0, 500);
    try {
      const result = await call<LocationIngestResult>(
        '/me/locations',
        { pings },
        this.tokens.accessToken,
      );
      log(`${this.name}: sent ${pings.length} queued ping(s), ${result.accepted} accepted`);
    } catch (err) {
      log(`${this.name}: could not send queued pings: ${(err as Error).message}`);
    }
  }

  async stop(): Promise<void> {
    this.socket?.disconnect();
    if (!this.tokens) return;
    await call('/me/duty/stop', {}, this.tokens.accessToken).catch(() => undefined);
    await call('/auth/logout', { refreshToken: this.tokens.refreshToken }).catch(() => undefined);
  }
}

// ---------- main ----------

function log(message: string): void {
  const time = new Date().toLocaleTimeString('en-IN', { hour12: false });
  console.log(`[${time}] ${message}`);
}

async function main(): Promise<void> {
  const credentials = readRiders();
  if (credentials.length === 0) {
    console.error(
      'No riders configured. Copy .env.simulator.example to .env.simulator in the repo root and\n' +
        'fill in SIM_RIDER_1_PHONE / SIM_RIDER_1_PASSWORD (up to 3 riders).',
    );
    process.exit(1);
  }

  const riders = credentials.map(
    (creds, i) =>
      new SimRider(
        creds,
        // 400 m, 700 m, 1 km loops at about 22, 29 and 36 km/h; alternate directions.
        new Route(400 + 300 * i, 6 + 2 * i, i % 2 === 0 ? 1 : -1, (i * 2 * Math.PI) / 3),
        95 - 12 * i,
      ),
  );

  log(`API ${API_URL}, centre ${CENTER.lat}, ${CENTER.lng}, a ping every ${INTERVAL_MS / 1000} s`);
  for (const rider of riders) {
    await rider.start();
    log(`${rider.name} logged in and started duty`);
  }
  if (riders.length < 3) log(`Only ${riders.length} rider(s) configured; up to 3 are supported.`);

  const tick = setInterval(() => {
    void Promise.all(riders.map((r) => r.tick(INTERVAL_MS / 1000))).then(() =>
      log(riders.map((r) => `${r.name}: ${r.lastResult}`).join(' | ')),
    );
  }, INTERVAL_MS);
  const refresh = setInterval(() => {
    for (const rider of riders)
      void rider.refreshTokens().catch((err: Error) => log(`${rider.name}: ${err.message}`));
  }, TOKEN_REFRESH_MS);

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(tick);
    clearInterval(refresh);
    log('Stopping duty for all riders…');
    await Promise.all(riders.map((r) => r.stop()));
    log('Done.');
    process.exit(0);
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
}

main().catch((err: unknown) => {
  console.error(`Simulator failed: ${(err as Error).message}`);
  if ((err as { cause?: { code?: string } }).cause?.code === 'ECONNREFUSED') {
    console.error(`Is the API running at ${API_URL}? Start it with: pnpm dev:api`);
  }
  process.exit(1);
});
