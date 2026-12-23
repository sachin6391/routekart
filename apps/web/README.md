# RouteKart web (owner dashboard)

Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui, TanStack Query, react-hook-form + zod (schemas from `@routekart/shared`).

## Run

```bash
cp .env.example .env.local      # NEXT_PUBLIC_API_URL=http://localhost:4000
pnpm dev:web                    # from the repo root; or `pnpm dev` for API + web together
```

Open http://localhost:3000.

## How auth works

- `/api/session/login|register|refresh|logout` are Next.js route handlers. They call the API server-to-server and keep the **refresh token in an httpOnly cookie** (`SameSite=Strict`, `Path=/api/session`). Page scripts can never read it.
- The **access token lives only in memory** (`src/lib/session.ts`). On page load the app calls `/api/session/refresh` to get a new one.
- `src/lib/api-client.ts` is the only way to call the API: it adds the token, and on a 401 refreshes once and retries.
- The browser calls the API directly at `NEXT_PUBLIC_API_URL`; the API allows this origin with CORS (`WEB_ORIGIN` in `apps/api/.env`).

## Layout

```
src/app/(auth)        login, register (redirect to /orders when logged in)
src/app/(dashboard)   protected: orders, riders, map (soon), settings
src/app/api/session   cookie-keeping session routes
src/components/ui     shadcn/ui components (add more with `pnpm dlx shadcn@latest add <name>`)
src/hooks             TanStack Query hooks per resource
```

Money from the API is in paise; forms take rupees and convert (`src/lib/format.ts`).
