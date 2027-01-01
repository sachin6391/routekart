# RouteKart

Real-time delivery management for local shops with their own riders.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-5FA04E?logo=nodedotjs&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-000000?logo=nextdotjs&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-61DAFB?logo=react&logoColor=black)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-FF4438?logo=redis&logoColor=white)

## Demo

**Video (2 min):** [Watch on Loom](https://www.loom.com/share/REPLACE_WITH_YOUR_LINK)

| Owner live map                                    | Orders                                 |
| ------------------------------------------------- | -------------------------------------- |
| ![Owner live map](docs/screenshots/owner-map.png) | ![Orders](docs/screenshots/orders.png) |

| Customer tracking page                                        | Rider app                                    |
| ------------------------------------------------------------- | -------------------------------------------- |
| ![Customer tracking page](docs/screenshots/tracking-page.png) | ![Rider app](docs/screenshots/rider-app.png) |

## Problem

Medical stores, kirana shops, bakeries and tiffin services often deliver with their own riders.
They manage everything on phone calls and WhatsApp, so the owner never knows where a rider is.
Customers keep calling to ask "where is my order?", and there is no proof that an order was delivered.

## Solution

RouteKart has three apps that share one API:

- **Owner dashboard** (web): create orders, assign riders, watch riders live on a map and check the proof of every delivery.
- **Rider app** (Android): today's orders, one-tap status updates, background GPS while on duty, and delivery with the customer's OTP or a photo.
- **Public tracking page** (web, no login): the customer follows the rider live on a map, with an ETA.

## Features (built so far)

**Accounts and security**

- Shop registration and login for owners; riders get a login from the owner.
- JWT access tokens and refresh tokens. Refresh tokens are stored hashed and rotated on every refresh, and reusing an old one ends all of that user's sessions.
- Multi-tenant: every database query is filtered by the shop (`businessId`).
- Every request is validated with zod. Login, registration and the public tracking API are rate limited.

**Orders**

- Order numbers per shop (RK-1001, RK-1002, …). The amount is calculated by the API from the items, in paise.
- A shared order state machine: `CREATED → ASSIGNED → PICKED_UP → OUT_FOR_DELIVERY → DELIVERED`, plus `FAILED` and `CANCELLED`.
- Assign or unassign riders, with a limit on active orders per rider. Full status history with who changed what, and when.
- Filters by status, rider, date and "flagged" (deliveries made far from the customer).

**Live tracking**

- The rider app sends GPS in the background while the rider is on duty (Android foreground service).
- The owner's live map shows every rider, coloured by status. Markers glide smoothly, and a rider with no ping for 2 minutes is marked offline.
- A customer tracking link `/track/<token>` is sent when the order goes out for delivery. It shows a status bar, the rider moving on a map, and "Rider Ramesh is 2.3 km away, about 8 min". It has link previews for WhatsApp.
- The order list on the dashboard updates live when a rider changes an order.

**Proof of delivery**

- The customer gets a 4-digit OTP with the tracking link. The rider enters it in the app to deliver.
- If the customer has no OTP, the rider can take a photo with the camera and write a note. The photo is uploaded straight to Cloudinary.
- The rider's location is saved with the proof. A delivery more than 200 m from the customer's pin is flagged on the dashboard.
- COD orders need "Cash collected" to be ticked before delivery.

**Auto-assign and routes**

- "Suggest rider" shows the 3 best riders for an order: on duty, near the shop (Redis GEO search), not full, ranked by distance plus a penalty for orders they already carry. One click assigns.
- Shop setting: auto-assign off, suggest only, or auto. In auto mode a job assigns the order right after it is created; with no rider free it retries every 2 minutes, then flags the order "Needs manual assign".
- Assignment is atomic: a rider with one free slot never gets two orders, and an order is never assigned twice.
- Each rider's active orders are put in the best visiting order (nearest neighbour + 2-opt) using road distances from OpenRouteService, with a straight-line estimate as fallback. The owner sees the route on the map; the rider app lists stops 1, 2, 3… with ETAs and a Navigate button.

**Rider app**

- Big buttons, high contrast, simple English only (no Hindi or Hinglish text).
- Duty on/off, phone-settings help for battery savers, and an offline banner (status changes are blocked while offline).

**Background jobs**

- BullMQ jobs send customer notifications (3 attempts with backoff) and mark stale riders offline every minute.
- Notifications use a console provider for now: the SMS text is printed in the API log.

## Roadmap

- [ ] Offline sync: an outbox in the rider app for status changes made without internet
- [ ] COD ledger: cash collected and settled, calculated from ledger entries
- [ ] Real SMS / WhatsApp provider for notifications
- [ ] Deployment (API, web, rider app build)

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        R[Rider app<br/>Expo / React Native]
        W[Owner dashboard<br/>Next.js]
        T[Tracking page<br/>Next.js /track/token]
    end

    subgraph API["API (Node.js + Express)"]
        REST[REST routes]
        WS[Socket.io]
        Q[BullMQ workers]
    end

    R -- "HTTP: orders, delivery proof,<br/>location batches" --> REST
    R -- "Socket.io: GPS pings (app open)" --> WS
    R -- "signed photo upload" --> CL[(Cloudinary)]
    W -- HTTP --> REST
    T -- "HTTP: safe fields only" --> REST

    REST --> M[(MongoDB Atlas<br/>orders, riders,<br/>time-series GPS history)]
    REST --> RD[(Redis / Upstash<br/>latest location, GEO set,<br/>active riders)]
    WS --> RD
    Q --> RD
    Q -- "notifications,<br/>stale riders" --> M

    WS -- "business room: riders, orders" --> W
    WS -- "/track namespace: rider location, status" --> T
```

- **Redis** holds the hot data: each rider's latest location and status, a GEO set of on-duty riders, and the time of each rider's last ping. It is also the Socket.io adapter and the BullMQ queue.
- **MongoDB** holds everything durable: shops, users, riders, orders and GPS history.
- The API never sends the Cloudinary secret to a client. The phone gets a short-lived signature and uploads the photo directly to Cloudinary.

## Hard problems I solved

**Live GPS without overloading the database**
Every ping goes to Redis: a hash with the rider's latest point, a GEO set, and a sorted set for stale checks. It is then pushed to the dashboard over Socket.io. MongoDB is written at most once every 30 seconds per rider, into a time-series collection with a 30-day TTL. Bad pings are dropped before saving: poor accuracy (worse than 100 m), impossible jumps (over 150 km/h) and out-of-order pings.

**Background location with an adaptive interval to save battery**
The rider app runs a background location task with an Android foreground service. When the rider is moving, it asks for high accuracy about every 5 s; when the rider is still, it drops to balanced accuracy about every 60 s. Location updates restart only when that mode changes. Pings are buffered on the phone and sent in batches, so a weak network does not lose them.

**One order state machine for the API, web and rider app**
The allowed transitions live once in `packages/shared`. The API rejects invalid changes with 409, and the web and rider app only show buttons the state machine allows. Each change is a conditional update inside a MongoDB transaction, so two people changing the same order at once cannot both win. The rider's active-order count is updated in the same transaction.

**A secure public tracking link**
The token is 16 random bytes (128 bits), so links cannot be guessed. A malformed token and an unknown token get the same bare 404. The response is built from a small safe type: no customer phone, address, items, amount, OTP or user ids. The rider's location is shown only while the order is out for delivery. Live updates use a separate Socket.io namespace. A Redis cache of each rider's current deliveries means a GPS ping never needs a database query to find which tracking pages to update.

**Proof of delivery with an OTP lock, signed uploads and a distance check**
Only a bcrypt hash of the OTP is stored. The plain OTP exists only in the notification job. Each OTP attempt is counted in one atomic database update _before_ the hash is checked, so even many parallel requests get at most 5 tries. After that the order is locked for 15 minutes. Photo URLs are accepted only from our Cloudinary account and the shop's own folder. A haversine check flags deliveries made far from the customer instead of blocking them.

## Tech stack

| Part                            | Technology                                                                                                                          |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Language                        | TypeScript (strict) everywhere                                                                                                      |
| API                             | Node.js, Express 5, Mongoose 8, zod, Socket.io 4 (+ Redis adapter), BullMQ, ioredis, pino                                           |
| Database                        | MongoDB Atlas (transactions, time-series collection, 2dsphere indexes)                                                              |
| Cache / realtime / queues       | Redis on Upstash                                                                                                                    |
| Owner dashboard + tracking page | Next.js 16 (App Router), React 19, TanStack Query, react-hook-form, Tailwind CSS 4, shadcn/ui, Leaflet + OpenStreetMap              |
| Rider app                       | Expo SDK 58 (development build), React Native, Expo Router, expo-location + expo-task-manager, expo-secure-store, expo-image-picker |
| File storage                    | Cloudinary (signed direct uploads)                                                                                                  |
| Tests                           | Jest, Supertest, mongodb-memory-server, ioredis-mock                                                                                |
| Tooling                         | pnpm workspaces, ESLint, Prettier, EAS Build                                                                                        |

## Project structure

```
routekart/
├── apps/
│   ├── api/                 Express API
│   │   └── src/
│   │       ├── config/      env (zod-validated), MongoDB, Redis
│   │       ├── routes/      Express routers
│   │       ├── controllers/ HTTP in/out, zod parsing
│   │       ├── services/    business logic (+ Jest tests next to them)
│   │       ├── models/      Mongoose models
│   │       ├── middlewares/ auth, rate limits, errors
│   │       ├── socket/      Socket.io server and /track namespace
│   │       ├── jobs/        BullMQ jobs (notifications, stale riders)
│   │       └── test/        API tests (Supertest)
│   ├── web/                 Next.js owner dashboard + public /track/[token] page
│   └── rider/               Expo rider app (screens in src/app, GPS in src/lib/tracking)
├── packages/
│   └── shared/              shared types, zod schemas, order state machine
└── scripts/
    └── simulate-riders.ts   drives test riders around a point
```

## Local setup

### Prerequisites

- Node.js 20 or newer, and pnpm 9 (run `corepack enable` once to get it)
- A MongoDB Atlas cluster (the API uses transactions, so it needs a replica set; Atlas clusters are)
- An Upstash Redis database (a `rediss://` URL)
- A Cloudinary account (only for photo proof)
- For the rider app: an Android phone and a free Expo account for EAS Build

There is no Docker: MongoDB and Redis are hosted services.

### Environment variables

Copy each example file and fill in your own values. The real files are git-ignored.

| File                  | Copy from                 | Variables                                                                                                                                                                                                                                                                                                                  |
| --------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/.env`       | `apps/api/.env.example`   | `NODE_ENV`, `PORT`, `MONGODB_URI`, `REDIS_URL`, `WEB_URL`, `WEB_ORIGIN`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `ORS_API_KEY` (optional), `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` (optional, see [docs/whatsapp.md](docs/whatsapp.md)) |
| `apps/web/.env.local` | `apps/web/.env.example`   | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WEB_URL`                                                                                                                                                                                                                                                                               |
| `apps/rider/.env`     | `apps/rider/.env.example` | `EXPO_PUBLIC_API_URL` (your laptop's LAN IP, not `localhost`)                                                                                                                                                                                                                                                              |
| `.env.simulator`      | `.env.simulator.example`  | `SIM_API_URL`, `SIM_RIDER_1_PHONE`, `SIM_RIDER_1_PASSWORD` (up to 3 riders), `SIM_CENTER_LAT`, `SIM_CENTER_LNG`, `SIM_INTERVAL_MS`                                                                                                                                                                                         |

### Run it

```bash
pnpm install

pnpm dev:api        # API on http://localhost:4000
pnpm dev:web        # dashboard on http://localhost:3000
# or both together:
pnpm dev
```

Open http://localhost:3000, register a shop, add riders and create orders.

**Rider simulator.** Add 1 to 3 riders in the dashboard, put their phones and temporary passwords in `.env.simulator`, then:

```bash
pnpm simulate
```

The riders go on duty and drive around `SIM_CENTER_LAT` / `SIM_CENTER_LNG`, and you can watch them on the dashboard's Map page.

**Rider app.** It runs as an Expo development build, because Expo Go cannot do background location. Build it once with EAS, and again after native changes:

```bash
npm install -g eas-cli
eas login
cd apps/rider
eas build --profile development --platform android   # install the APK on your phone
cd ../..
pnpm dev:rider                                        # starts Metro for the dev build
```

The phone and the laptop must be on the same Wi-Fi network. See [apps/rider/README.md](apps/rider/README.md) for details and for testing background tracking.

**Tracking page on a phone.** Set `WEB_URL` (API) and `NEXT_PUBLIC_WEB_URL` (web) to `http://<your LAN IP>:3000`, so tracking links open on the phone.

## Tests

```bash
pnpm test        # all workspaces
pnpm lint        # ESLint
pnpm typecheck   # TypeScript in every workspace
```

- **API:** Jest + Supertest against a real in-memory MongoDB replica set (mongodb-memory-server) and ioredis-mock, so no external service is needed. The first run downloads a MongoDB binary. The tests cover auth, multi-tenant access, order transitions, live locations and sockets, tracking-page privacy, OTP locking, photo URL checks and the distance check.
- **Shared:** the order state machine and zod schemas.
- The web dashboard and rider app have no automated tests yet. They are checked with TypeScript and ESLint.
