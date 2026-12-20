# CareSync API

Backend for **CareSync — Next-Gen Telehealth & Specialist Care Booking Platform**.
A separate Express + TypeScript service that owns the MongoDB data layer,
authentication, payments, analytics and the AI assistant.

> **Status:** infrastructure complete, product modules in progress.
> The `operator` module works today; auth, slots, appointments, payments,
> analytics and AI land per `../docs/development-roadmap.md`.

**Frontend:** `../web` (Next.js) · **Design docs:** `../docs/`

---

## Tech stack

| Layer | Choice |
|---|---|
| Runtime | Node.js 22 |
| Framework | Express 5 (TypeScript, ESM-compatible `Node16` resolution) |
| Database | MongoDB Atlas via Mongoose 9 |
| Validation | Zod |
| Security | helmet, express-rate-limit, explicit CORS allow-list |
| Auth | Better Auth + Google OAuth *(Phase 1, mounted at `/api/auth`)* |
| Payments | SSLCommerz Sandbox *(Phase 4)* |
| AI | Gemini API *(Phase 7)* |
| Lint / build | ESLint 9 flat config, `tsc` |

---

## Local setup

```bash
# 1. Install dependencies
npm install

# 2. Create your environment file (never commit the real one)
cp .env.example .env
#    then edit .env — at minimum DATABASE_URL must point at your Atlas cluster

# 3. Start in watch mode (tsx + nodemon)
npm run dev
```

The server listens on `http://localhost:8080` by default.

Verify it:

```bash
curl http://localhost:8080/api/health
# {"success":true,"data":{"status":"ok","database":"connected",...}}
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Watch-mode server via `tsx` (no build step needed) |
| `npm run build` | Compile `src/` → `dist/` |
| `npm start` | Run the compiled build (`node dist/server.js`) |
| `npm run type-check` | `tsc --noEmit` |
| `npm run lint` | ESLint over the whole repo |
| `npm run lint:fix` | ESLint with autofix |
| `npm test` | Placeholder — no test suite exists yet |

**Verify before every commit:** `npm run type-check && npm run build && npm run lint`

---

## Project structure

```
api/
├── .env.example          every variable the app reads, with placeholders
├── .gitignore            ignores node_modules, dist, .env (keeps .env.example)
├── eslint.config.mjs     ESLint 9 flat config (non-type-aware, fast)
├── tsconfig.json         strict TS, Node16 resolution, src/ → dist/
└── src/
    ├── server.ts         entrypoint: connect DB, then listen, handle fatal errors
    ├── app.ts            middleware pipeline, CORS, health check, error boundary
    ├── routes/index.ts   module registry — new modules are registered here
    │
    ├── config/
    │   ├── env.ts        Zod-validated process.env; trims values, exits on invalid config
    │   └── db.ts         Mongoose connection + connection event logging
    │
    ├── errors/
    │   └── app-error.ts  AppError: status + machine code + field details
    │
    ├── middlewares/
    │   ├── request-id.ts          x-request-id correlation id on every response
    │   ├── validate.ts            Zod body/query/params validation → 400 + details
    │   ├── not-found.ts           JSON 404 for unmatched routes
    │   └── globalErrorHandler.ts  normalises any failure into the API envelope
    │
    ├── shared/
    │   ├── api-response.ts  sendSuccess / sendError — the only envelope builders
    │   ├── pagination.ts    .skip()/.limit() parsing + meta block + stable sort
    │   └── logger.ts        levelled structured logger (pretty in dev, JSON in prod)
    │
    └── modules/
        └── operator/        ★ existing, preserved
            ├── operator.interface.ts   TypeScript contract
            ├── operator.model.ts       Mongoose schema (Doctor | Clinic)
            ├── operator.service.ts     business logic + queries
            ├── operator.controller.ts  request/response handling
            └── operator.route.ts       route definitions
```

**The module pattern is the unit of growth.** To add a feature (slots,
appointments, payments, …) create `src/modules/<name>/` with those same five
files and register it in `src/routes/index.ts`. Do not restructure existing
modules.

---

## API surface

Base path: `/api/v1`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/` | — | service banner |
| GET | `/api/health` | — | liveness/readiness for Render; `503` when MongoDB is down |
| GET | `/api/v1/operators` | — | list operators |
| POST | `/api/v1/operators` | *(Phase 1: `OPERATOR`)* | create operator |
| GET | `/api/v1/operators/:id` | — | operator detail |

`/api/auth/*` (Better Auth) will be mounted in Phase 1.

### Response envelope

The frontend depends on this exact shape — see `../docs/api-design.md`.

```jsonc
// success
{ "success": true, "data": { … }, "meta": { "page": 1, "limit": 12, "total": 57, "totalPages": 5 } }

// error
{ "success": false, "error": { "code": "SLOT_CONFLICT", "message": "…",
                               "details": [{ "path": "startTime", "message": "…" }],
                               "requestId": "…" } }
```

Status codes: `400` validation · `401` unauthenticated · `403` wrong role ·
`404` not found · `409` conflict/duplicate · `422` semantic · `429` rate limited ·
`500` unexpected (never leaks internals).

---

## Environment variables

See [`.env.example`](.env.example) for the full annotated list.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | ✅ | MongoDB Atlas connection string |
| `NODE_ENV` | | `development` \| `test` \| `production` |
| `PORT` | | defaults to `8080` |
| `CLIENT_URL` | | comma-separated CORS origins (defaults to `http://localhost:3000`) |
| `RATE_LIMIT_MAX` | | requests per IP per 15 min (default `300`) |
| `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_*` | Phase 1 | auth |
| `SSLCOMMERZ_*` | Phase 4 | payments |
| `GEMINI_API_KEY` | Phase 7 | AI |

`src/config/env.ts` is the **only** module that reads `process.env`. Values are
trimmed on read and the process exits with a readable message if required
values are missing.

> ⚠ **Secrets must never be committed.** `.env` is gitignored; commit only
> `.env.example` with placeholders.

---

## Deployment (Render)

- **Build:** `npm run build`
- **Start:** `npm start`
- **Health check path:** `/api/health` (returns `503` when the database is
  unreachable, so Render reports a degraded instance rather than serving
  traffic it cannot fulfil)
- Set `CLIENT_URL` to the deployed Vercel origin so credentialed CORS works.
- The app sets `trust proxy` to one hop so secure cookies and client IPs resolve
  correctly behind Render's proxy.

---

## Related documents

| Doc | Contents |
|---|---|
| `../docs/requirements.md` | consolidated assignment requirements + open decisions |
| `../docs/architecture.md` | system topology, middleware pipeline, security posture |
| `../docs/database-design.md` | collections, indexes, concurrency strategy |
| `../docs/api-design.md` | full endpoint contract |
| `../docs/development-roadmap.md` | phase-by-phase plan |
| `../docs/frontend-architecture.md` | frontend design contract |
