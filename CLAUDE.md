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
  rider/      Expo rider app (not created yet)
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
- **Login, refresh and logout are the only lookups not scoped by businessId**: the phone (or token) is what identifies the business. User phones are unique across all businesses.
- **Refresh tokens** are JWTs stored as SHA-256 hashes, rotated on every refresh. Reusing an old one revokes all of that user's sessions.
- **Status changes**: `/orders/:id/assign` is the only way into `ASSIGNED`. Riders may only set `PICKED_UP`, `OUT_FOR_DELIVERY`, `DELIVERED`, `FAILED`, and only on their own orders. `rider.activeOrders` goes up on assign and down when an order leaves the rider (unassign, delivered, failed, cancelled), in the same transaction.
- **Errors** are `{ error: { code, message, details? } }`. Throw `AppError` helpers from `lib/errors.ts`; the central `errorHandler` maps zod (400), `InvalidTransitionError` (409) and duplicate keys (409).
- **Tests** for the API use Supertest + mongodb-memory-server (a replica set, for transactions) in `apps/api/src/test`.

## Web conventions (decided in Phase 1B)

- **Tokens**: access token in memory only (`apps/web/src/lib/session.ts`), never localStorage. Refresh token in an httpOnly cookie set by the Next.js routes in `apps/web/src/app/api/session/*`; the browser never sees it.
- **API calls** only through `apiFetch` (`apps/web/src/lib/api-client.ts`), wrapped in TanStack Query hooks in `apps/web/src/hooks`. Mutation errors are toasted globally with the API's message.
- **Forms**: react-hook-form + zod, built from the schemas in `packages/shared`. Forms take rupees and lat/lng text; convert to paise and GeoJSON `[lng, lat]` before sending.
- **Status buttons** come from `canTransition` in `packages/shared`, never a hard-coded list.
- **UI**: shadcn/ui components in `apps/web/src/components/ui`. Every data view has a loading skeleton, an empty state and an error state with retry.
- **API changes** for the web need the user's OK first. Added in 1B: `GET /auth/me`, CORS for `WEB_ORIGIN`, rate limit only on login/register.

## Commands

```
pnpm install       install all workspaces
pnpm dev           run API and web together
pnpm dev:api       run the API with tsx watch (needs apps/api/.env)
pnpm dev:web       run the web dashboard on :3000 (needs apps/web/.env.local)
pnpm lint          ESLint over the whole repo
pnpm test          run Jest in every workspace that has tests
```
