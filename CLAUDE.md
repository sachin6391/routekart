# RouteKart

RouteKart is a delivery management platform for local shops (medical stores, kirana, bakery, tiffin) that run their own delivery riders.

- **Owner web dashboard**: Next.js (App Router) + TypeScript + Leaflet (`apps/web`)
- **Rider app**: Expo React Native + TypeScript, background GPS, offline outbox later (`apps/rider`)
- **Public tracking page**: inside the Next.js app at `/track/[token]`
- **API**: Node.js + Express + TypeScript, MongoDB (Mongoose, hosted on MongoDB Atlas), Redis (hosted on Upstash, TLS `rediss://` URL), BullMQ, Socket.io (`apps/api`)

## Folder structure

pnpm workspaces:

```
apps/
  api/        Express API (MVC: routes, controllers, services, models, middlewares)
  web/        Next.js owner dashboard (public tracking page /track/[token] comes later)
  rider/      Expo rider app (Expo Router, screens in src/app)
scripts/      dev tools run with tsx (simulate-riders.ts)
packages/
  shared/     Shared types, zod schemas, orderStateMachine. Imported by api, web and rider
```

API layout (`apps/api/src`):

```
config/       env (zod-validated), mongo, redis
routes/       Express routers, wiring only
controllers/  HTTP in/out: parse with zod, call a service, send the response
services/     business logic, with Jest tests next to them (*.test.ts)
models/       Mongoose models
middlewares/  auth, validation, error handling
```

## Rules

- **Strict TypeScript** everywhere. No `any` unless there is a comment explaining why.
- **zod validation for every request** (body, params, query) before it reaches a service.
- **Multi-tenant**: every DB query is filtered by `businessId`. No exceptions.
- **Locations are GeoJSON** points, coordinates in `[lng, lat]` order.
- **Order status changes only through `orderStateMachine`** in `packages/shared`. Never set `order.status` directly.
- **Money only through ledger entries**. Never store or update a balance field; balances are computed from the ledger.
- **Secrets only in `.env`** files, which are git-ignored. `.env.example` holds placeholders only.
- **No Docker**. MongoDB runs on Atlas and Redis on Upstash.
- **Small functions**, each doing one thing.
- **Services must have Jest tests.**
- **MVC style in the API**: routes, controllers, services, models, middlewares.

## Order statuses

`CREATED`, `ASSIGNED`, `PICKED_UP`, `OUT_FOR_DELIVERY`, `DELIVERED`, `FAILED`, `CANCELLED`

## Conventions (decided in Phase 1A)

- **Money is integer paise** (₹1 = 100). `order.amount` is computed by the API from items; clients never send it.
- **Dates for filters and "today" are IST** (`apps/api/src/lib/time.ts`).
- **Login, refresh, logout, the public tracking lookup and the shop lookup by slug are the only lookups not scoped by businessId**: the phone (or token, or slug) is what identifies the business. User phones are unique across all businesses. After the tracking lookup, every query uses the order's businessId.
- **Refresh tokens** are JWTs stored as SHA-256 hashes, rotated on every refresh. Reusing an old one revokes all of that user's sessions.
- **Status changes**: `/orders/:id/assign` is the only way into `ASSIGNED`. Riders may only set `PICKED_UP`, `OUT_FOR_DELIVERY`, `FAILED` through `/status`, and only on their own orders; they reach `DELIVERED` only through `POST /orders/:id/deliver` with proof (Phase 3B). Staff may still mark `DELIVERED` through `/status` (no proof is saved). `rider.activeOrders` goes up on assign and down when an order leaves the rider (unassign, delivered, failed, cancelled), in the same transaction.
- **Errors** are `{ error: { code, message, details? } }`. Throw `AppError` helpers from `lib/errors.ts`; the central `errorHandler` maps zod (400), `InvalidTransitionError` (409) and duplicate keys (409).
- **Tests** for the API use Supertest + mongodb-memory-server (a replica set, for transactions) in `apps/api/src/test`.

## Web conventions (decided in Phase 1B)

- **Tokens**: access token in memory only (`apps/web/src/lib/session.ts`), never localStorage. Refresh token in an httpOnly cookie set by the Next.js routes in `apps/web/src/app/api/session/*`; the browser never sees it.
- **API calls** only through `apiFetch` (`apps/web/src/lib/api-client.ts`), wrapped in TanStack Query hooks in `apps/web/src/hooks`. Mutation errors are toasted globally with the API's message.
- **Forms**: react-hook-form + zod, built from the schemas in `packages/shared`. Forms take rupees and lat/lng text; convert to paise and GeoJSON `[lng, lat]` before sending.
- **Status buttons** come from `canTransition` in `packages/shared`, never a hard-coded list.
- **UI**: shadcn/ui components in `apps/web/src/components/ui`. Every data view has a loading skeleton, an empty state and an error state with retry.
- **API changes** for the web need the user's OK first. Added in 1B: `GET /auth/me`, CORS for `WEB_ORIGIN`, rate limit only on login/register.

## Rider app conventions (decided in Phase 1C)

- **Expo SDK 58 + Expo Router**, run as a development build (expo-dev-client, built with EAS) since Phase 2B; Expo Go cannot do background location. For quick tries in Expo Go on Android, `src/lib/tracking/expo-go-updates.ts` watches location only while the app is open. pnpm's default isolated install works with Metro (SDK 52+ configures monorepos itself), so there is no `metro.config.js` and no `node-linker=hoisted`. Keep exactly one React version in `apps/rider`.
- **API URL** from `EXPO_PUBLIC_API_URL` in `apps/rider/.env`: the laptop's LAN IP (e.g. `http://192.168.1.10:4000`), never `localhost`. Restart Metro after changing it.
- **Tokens** in `expo-secure-store` (`src/lib/token-store.ts`), never AsyncStorage. One client, `apiFetch` (`src/lib/api-client.ts`): refresh once on 401, shared refresh promise, a network error never logs the rider out.
- **Only role `rider`** may stay logged in; any other role is logged out with a clear message.
- **Status buttons** = `RIDER_ACTIONS` (mirrors the API's rider list) filtered by `canTransition`. Delivered and Failed ask for confirmation; Failed needs a reason, sent as the status `note`.
- **UI**: big touch targets (64 px+), high contrast, simple English only (no Hindi or Hinglish text). Every data screen has loading, empty and error-with-retry states.
- **Offline**: a banner from `expo-network`, and status actions are blocked with a message. The offline outbox comes in Phase 5.

## Background GPS conventions (decided in Phase 2B)

- **Entry** is `apps/rider/index.ts`: it imports `src/lib/tracking/task.ts` (TaskManager.defineTask) and `duty.ts` before `expo-router/entry`, because Android may start the app in the background with no screen mounted.
- **Tracking code** lives in `apps/rider/src/lib/tracking`: `adaptive.ts` (pure rules), `location-updates.ts` (start/stop, per-mode options, foreground service "RouteKart: duty on"), `sender.ts`, `ping-buffer.ts`, `tracking-store.ts`, `rider-socket.ts`, `duty.ts`, `permissions.ts`.
- **Adaptive interval**: "moving" = High accuracy, ~5 s; "still" = Balanced, ~60 s. Location updates are restarted only when the mode changes. No distance filter in the request (Android would go silent when the rider stops); the 10 m rule is applied in `adaptive.ts`.
- **Sending**: background → HTTP `POST /me/locations` in batches of up to 50; socket only while the app is on screen. Every ping is buffered first (AsyncStorage, max 200, oldest dropped) and removed after a successful send. If the API answers `off_duty` while the phone is on duty (stale job after 2 min offline), the app calls `/me/duty/start` again and resends.
- **Tokens** are readable after first unlock (`AFTER_FIRST_UNLOCK`) and loaded on demand by `apiFetch`, so the background task can refresh them. A refused refresh ends the session and stops tracking.
- **Logout / stop duty**: stop updates, flush if possible, `POST /me/duty/stop`, clear the buffer and tracking state.

## Live location conventions (decided in Phase 2A)

- **Socket.io** on the API's HTTP server, WebSocket transport only (no sticky sessions needed). The handshake sends `auth: { token: <access token> }`; bad tokens get `connect_error` "unauthorized", and the server disconnects a socket when its token expires. Clients refresh the token and connect again.
- **Rooms**: owners/dispatchers join `business:<businessId>`, riders join `rider:<riderId>`. Event names and room helpers come from `SOCKET_EVENTS` / `businessRoom` / `riderRoom` in `packages/shared`. Services emit only through `apps/api/src/lib/realtime.ts`.
- **Redis** (all access in `services/live-store.ts`): `rider:<riderId>` hash (latest ping, status, name), `riders:geo:<businessId>` GEO set (on-duty riders), `riders:active` sorted set (last ping time, read by the stale job). The Socket.io Redis adapter and BullMQ use their own connections (`createRedisConnection`).
- **On duty** = rider status is not `offline`. Pings from off-duty riders, with accuracy worse than 100 m, implying more than 150 km/h since the last saved ping, or older than it, are ignored (counted by reason in the ack).
- **History** goes to the `locationPings` time-series collection (30-day TTL), and `rider.lastLocation` is updated, at most once per 30 s per rider, by the ping's `recordedAt`.
- **Stale riders**: a BullMQ job scheduler runs every 60 s and marks riders with no ping for 2 minutes offline. Only riders who started duty or sent a ping are watched, so a rider set to available on the dashboard by hand is never marked stale.
- **Tests** use `ioredis-mock` (set up for every API test file in `src/test/setup-redis.ts`). It has no GEO commands; `src/test/redis-mock.ts` stubs GEOADD/GEOPOS, so keep GEO commands out of `multi()`/`pipeline()`.
- **Simulator**: `scripts/simulate-riders.ts` with credentials in the git-ignored `.env.simulator` (see `.env.simulator.example`).

## Tracking link conventions (decided in Phase 3A)

- **Tracking token**: `crypto.randomBytes(16).toString('base64url')` (22 chars), set on order create, unique partial index. The link is `<WEB_URL>/track/<token>` (`WEB_URL` in `apps/api/.env`).
- **OTP**: 4 digits; only a bcrypt `otpHash` is stored (`select: false`, also removed in `toJSON`), plus `otpAttempts` and `otpLockedUntil`. A new OTP is made when the order goes `OUT_FOR_DELIVERY`; its plain value exists only in the notification job data. Never return or log it (the dev `ConsoleProvider` prints the SMS text, which stands in for the SMS itself). Business setting `settings.otpRequired` (default true) is used from Phase 3B.
- **Notifications**: `services/notification.service.ts` (provider interface `send(job)`; `WhatsAppProvider` when `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` are set, else `ConsoleProvider`; setup and templates in `docs/whatsapp.md`), queued with BullMQ in `jobs/notifications.job.ts`: 3 attempts, exponential backoff (`PermanentNotificationError` is not retried), jobs deleted on success and after a day when failed.
- **After-commit effects** of an order change live in `services/order-effects.service.ts` (deliveries cache, SMS, tracking page emits). They never fail the request.
- **Public API**: `GET /track/:token`, no login, CORS `*`, rate limit 60/min per IP, `Cache-Control: no-store`. Malformed and unknown tokens both get a bare 404 `Not found`. Returns only `PublicTracking` from `packages/shared/src/tracking.ts`: never customer phone or address, items, amount, OTP or user ids. Rider location only while `OUT_FOR_DELIVERY`.
- **Live updates**: Socket.io namespace `/track` (no JWT; handshake `auth: { token }`, connect_error `not_found`), room `track:<orderId>`. It gets a full snapshot (`track:status`) on connect and on every status change, and `track:location` on rider pings; it is disconnected once the order is final. Pings find the orders through the Redis hash `rider:<riderId>:deliveries` (orderId → customer "lat,lng"), so a ping costs no MongoDB query; it is rebuilt from MongoDB with the rider's live state.
- **ETA**: `services/eta.service.ts`, haversine × 1.3 road factor at 20 km/h, rounded, minimum 2 min. Swap the file for a routing API later.
- **Web page** `/track/[token]`: public, mobile-first, no sidebar, server-rendered first (also for link previews: `generateMetadata` + a generic `opengraph-image`, noindex), then live through `src/hooks/use-tracking.ts` with polling while the socket is down. `NEXT_PUBLIC_WEB_URL` is the base for tracking links and preview images. `AuthProvider` skips its session refresh on `/track/`.

## Proof of delivery conventions (decided in Phase 3B)

- **Deliver**: `POST /orders/:id/deliver` (rider, own order, `OUT_FOR_DELIVERY` only) with `deliverOrderSchema` from `packages/shared`: `{ method: 'otp', otp }` or `{ method: 'photo', photoUrl, note }`, plus `lat`, `lng`, and `codCollected: true` for COD. Logic in `services/delivery.service.ts`. Answers `{ order, farDelivery, distanceMeters }`.
- **OTP attempts**: each attempt is counted _before_ the hash is compared, in one atomic `findOneAndUpdate` that matches only while `otpAttempts < 5` and there is no lock. After 5 wrong attempts `otpLockedUntil = now + 15 min` and the API answers 423 `OTP_LOCKED`; a wrong OTP is 400 `WRONG_OTP` with `details.attemptsLeft`. After the lock time the count starts again. Delivery resets attempts and removes `otpHash` (used up).
- **Photos**: taken with the camera only, compressed on the phone (max 1280 px wide, JPEG 0.6), uploaded straight to Cloudinary with a signature from `GET /uploads/signature` (rider only; signs `folder` + `timestamp` with SHA-1; `services/upload.service.ts`). Cloudinary credentials are `CLOUDINARY_*` in `apps/api/.env` only; without them the endpoint answers 503. On deliver, `photoUrl` must be `https://res.cloudinary.com/<our cloud>/image/upload/[v123/]routekart/<businessId>/proofs/<id>.<ext>`, else 400 `INVALID_PHOTO_URL`.
- **Business settings**: `allowPhotoProof` (default true), `deliveryRadiusMeters` (default 200). Defaults in `DEFAULT_BUSINESS_SETTINGS` (`packages/shared`).
- **Distance**: haversine from the rider to the customer's pin. Farther than `deliveryRadiusMeters` still delivers but sets `flags.farDelivery = true`; the distance is `proof.distanceMeters`. `GET /orders?flagged=true` lists flagged orders.
- **Saved proof**: `order.proof = { method, photoUrl?, note?, riderLocation (GeoJSON), distanceMeters?, codCollected?, verifiedAt }`.
- **Live**: every order status change emits `business:order-update` (`{ orderId, orderNo, status }`) to the business room; the web orders page reloads on it.
- **Rider app**: the Deliver screen is `src/app/deliver/[id].tsx`; photo and location helpers are in `src/lib/proof`. expo-image-picker and expo-image-manipulator are native, so adding them needed a new development build.

## Auto-assign and route conventions (decided in Phase 4)

- **Settings**: `settings.autoAssign` (`off` default, `suggest`, `auto`), `assignRadiusKm` (default 5), `loadWeight` (default 1.5), changed with `PATCH /settings` (owner, `updateSettingsSchema`). Read them through `services/settings.service.ts`.
- **Candidates** (`services/assignment.service.ts`): `GEOSEARCH riders:geo:<businessId>` from the shop within `assignRadiusKm`, then keep riders with a ping under 2 min, live status not offline, MongoDB status `available`/`busy` and `activeOrders < maxOrders`. **Score = distanceKm + loadWeight × activeOrders** (lower is better); distance is rider → shop from the distance matrix.
- **Atomic assign**: `assignOrder` runs in a transaction: the order update matches only `status: 'CREATED'`, the rider update matches only `activeOrders < maxOrders` with `$inc`. A failed slot (`RIDER_AT_CAPACITY`) moves to the next candidate; a changed order stops. `activeOrders` goes down in the same transaction as delivered/failed/cancelled/unassign.
- **Auto mode**: order create queues a BullMQ job (`jobs/auto-assign.job.ts`, jobId `order-<id>`, 6 attempts, fixed 2 min backoff). After the last failed try the order gets `needsManualAssign: true` (shown as a badge; `GET /orders?needsManualAssign=true`); any assign clears it. Auto assignments have a history entry with no `by` and `auto: true`.
- **Distance** (`services/distance/`): `getMatrix(points)` returns meters and seconds. `OrsProvider` (OpenRouteService matrix, driving-car, 5 s timeout, max 50 points) when `ORS_API_KEY` is set; `HaversineProvider` (straight line × 1.3, 20 km/h) otherwise and on any ORS error. A 429 or bad key pauses ORS (`distance:paused`). ORS results are cached in Redis for 10 min under `matrix:<provider>:<sha1 of coords rounded to 4 decimals>`; estimates are not cached.
- **Routes** (`services/route.service.ts`, `services/route/optimize.ts`): stops are the rider's `ASSIGNED`/`PICKED_UP`/`OUT_FOR_DELIVERY` orders. Start = the shop until an order is picked up, then the rider's live location. Nearest neighbour, then 2-opt until no gain (up to 15 stops; more get nearest neighbour only); orders without a pin go last. ETA = travel time + 2 min per earlier stop. Saved in `routes` (one per business, rider and IST date) with a signature of the stops; `GET` recomputes when the signature is stale.
- **Recompute**: assign, cancel, deliver, fail and unassign queue `jobs/routes.job.ts` (BullMQ deduplication `route-<riderId>`, 30 s debounce). After saving, the API emits `rider:route` to the rider and `business:route-update` to the business (`{ riderId }`); clients refetch.
- **Endpoints**: `GET /orders/:id/suggest-riders`, `POST /orders/:id/auto-assign`, `GET /riders/:id/route` (staff), `GET /me/route` (rider), `PATCH /settings` (owner).
- **Clients**: web "Suggest rider" in the orders row and drawer, settings form, route line with numbered stops on the map. Rider Today tab in route order with stop numbers and ETAs; Navigate opens `google.com/maps/dir/?api=1&destination=…&travelmode=two-wheeler`. Rider screens listen to socket events through `onRiderSocketEvent`.

## Customer page conventions

- **Page**: `/shop/<slug>` in the web app, one per shop. Customers log in with phone + OTP and see only their own orders at that shop. Anyone can see the items; ordering needs the login.
- **Separate from staff**: a customer is a `Customer` (unique per `businessId` + phone), never a `User` or a `Role`. Sessions are opaque random tokens stored as SHA-256 hashes (`customerSessions`, 30 days), checked by `requireCustomer`; they never work on staff endpoints, and staff JWTs never work on `/shop`.
- **Login OTP** (`services/customer-auth.service.ts`): 6 digits, bcrypt hash only, 5 min, used once, 5 attempts (counted before comparing), one SMS per 30 s and 5 per hour per phone and shop. Job kind `login-otp`.
- **Phones**: `customerPhoneSchema` turns any usual form into 10 digits; orders are matched with `phoneVariants`, because shops may save `+91…`.
- **Orders**: `CustomerOrder` in `packages/shared/src/customer.ts` lists every field a customer may see. Add fields there on purpose, never return the order document.
- **Items**: `Product` (name, description, price in paise, `available`), managed by staff at `/products` and on the web page `/items`. Orders copy name and price.
- **Placing an order** (`placeOrderSchema`, `placeCustomerOrder`): the page sends ids, quantities, `expectedAmount` and a `requestId`. Prices come only from the items (a different total is 409 `PRICE_CHANGED`), the phone only from the session, payment is always COD. The same `requestId` returns the same order (unique index). At most 5 orders may wait per customer.
- **Accepting**: a customer order (`source: 'customer'`) stays `CREATED`, also in auto-assign mode, until staff assign a rider (accept) or cancel it. The event `business:order-update` carries `placedByCustomer: true` once, which shows the "New order" alert.
- **Endpoints**: `GET /shop/:slug`, `/products`, `POST /shop/:slug/login/otp`, `/login/verify`, `/logout`, `GET /shop/:slug/me`, `/orders`, `POST /shop/:slug/orders`; staff `GET/POST /products`, `PATCH/DELETE /products/:id`.
- **Web**: the browser calls only `/api/shop/<slug>/*` (Next.js routes, `lib/server/shop-session.ts`), which keep the session in the httpOnly cookie `rk_customer` with the path of that shop. Not `apiFetch`, which is the staff session.

## Commands

```
pnpm install       install all workspaces
pnpm dev           run API and web together
pnpm dev:api       run the API with tsx watch (needs apps/api/.env)
pnpm dev:web       run the web dashboard on :3000 (needs apps/web/.env.local)
pnpm dev:rider     run Metro (expo start --dev-client) for the rider dev build (needs apps/rider/.env)
pnpm simulate      drive up to 3 riders around a point (needs .env.simulator and a running API)
pnpm lint          ESLint over the whole repo
pnpm test          run Jest in every workspace that has tests
```
