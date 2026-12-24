# CareSync API

Backend for **CareSync — Next-Gen Telehealth & Specialist Care Booking Platform**.
A separate Express + TypeScript service that owns the MongoDB data layer,
authentication boundary, booking domain, payments, analytics and notifications.

**Frontend:** `../web` (Next.js, defaults to `http://localhost:8080`) ·
**Design docs:** `../docs/`

---

## Tech stack

| Layer | Choice |
|---|---|
| Runtime | Node.js 22 |
| Framework | Express 5 (TypeScript, `Node16` resolution, CommonJS output) |
| Database | MongoDB Atlas via Mongoose 9 |
| Validation | Zod (strict schemas — unknown fields rejected) |
| Auth | Better Auth (MongoDB adapter) at `/api/auth` — email/password, Google OAuth, JWT plugin |
| Authorization | Verified JWT via `requireAuth` / `requireRole` + DB-reloaded roles |
| Security | helmet, express-rate-limit, credentialed explicit-origin CORS |
| Payments | SSLCommerz Sandbox — gateway-verified server-to-server |
| AI | Gemini *(Phase 7, not yet mounted)* |
| Lint / build | ESLint 9 flat config, `tsc` |

---

## Local setup

```bash
npm install
cp .env.example .env          # never commit the real .env
# at minimum set DATABASE_URL and BETTER_AUTH_SECRET
npm run dev                   # http://localhost:8080
```

```bash
curl http://localhost:8080/api/health
# {"success":true,"data":{"status":"ok","database":"connected",...}}
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Watch mode (`tsx` + nodemon) |
| `npm run build` | Compile `src/` → `dist/` |
| `npm start` | Run the compiled build |
| `npm run type-check` | `tsc --noEmit` |
| `npm run lint` / `lint:fix` | ESLint |
| `npm run verify:modules` | 36 live domain checks against Atlas |
| `npm run verify:auth` | 16 live auth checks (3 roles, JWT, logout) |
| `npm run seed:admin` | Controlled ADMIN provisioning |

**Verify before every commit:** `npm run type-check && npm run build && npm run lint`.

---

## Project structure

```
api/
├── .env.example · .gitignore · eslint.config.mjs · tsconfig.json
├── src/
│   ├── server.ts             bootstrap: connect DB, listen, graceful failure
│   ├── app.ts                helmet → request-id → CORS → rate limit → routes
│   │                         → /api/health → 404 → error boundary
│   ├── routes/index.ts       module registry — new modules are added here
│   ├── config/               env.ts (Zod, only reader of process.env) · db.ts
│   ├── errors/app-error.ts   AppError: status + code + per-field details
│   ├── middlewares/          auth.ts · validate.ts · request-id.ts · not-found.ts
│   │                         globalErrorHandler.ts
│   ├── shared/               api-response.ts · pagination.ts · logger.ts
│   │                         async-handler.ts
│   ├── types/express.d.ts    Request.auth augmentation
│   └── modules/<name>/       interface · model · schema(Zod) · service
│                             · controller · route
└── scripts/verify-modules.ts live verification harness
```

### Modules

| Folder | Model | Purpose |
|---|---|---|
| `user` | `user` | Better Auth user extended with `role`, `bio`, `phone`; profile + admin role management |
| `operator` | `operator` | **Existing module, extended**: Doctor/Clinic, department, verification fields, ratings, compound search |
| `department` | `department` | 6 specialty categories, admin CRUD |
| `verification` | `verificationrequest` | Credential submission + admin approve/reject, syncs `operator` |
| `slot` | `slot` | Availability CRUD, overlap detection, unique `{operator,date,startTime}` |
| `appointment` | `appointment` | Atomic slot claim → 409, patient cancel, operator queue, status transitions |
| `payment` | `payment` | SSLCommerz initiate + callback verification, idempotency, receipts |
| `review` | `review` | One review per completed appointment, maintains `operator.ratingAverage` |
| `prescription` | `prescription` | Doctor-issued medicines/advice, scoped read |
| `consultation-note` | `consultationnote` | Downloadable consultation documents |
| `notification` | `notification` | In-app inbox, unread count, mark-read |
| `wishlist` | `savedspecialist` | Saved specialists, unique `{patient,operator}` |
| `ticket` | `supportticket` | Public contact form + admin support queue |
| `analytics` | — | Challenge 1: `$match`/`$group`/`$project` revenue + rating aggregation |

Every model uses `timestamps: true`, ObjectId refs, and indexes on its search fields.

---

## Security rules enforced in code

1. **Identity never comes from the body.** `requireAuth` accepts only a JWT
   cryptographically verified by Better Auth's `auth.api.verifyJWT` (JWKS
   signature, `exp`, `iss`, `aud`), then reloads the user from MongoDB so a
   stale role claim cannot escalate. Injected `userId`, `role`, `operatorId`,
   `doctorId`, `status` and `paymentStatus` are rejected by strict Zod schemas
   and service allow-lists.
2. **Role checks** (`requireRole("USER"|"OPERATOR"|"ADMIN")`) on every protected
   route → `401` unauthenticated, `403` wrong role.
3. **Ownership checks in services** — patients see only their own appointments,
   prescriptions, notes, payments and notifications; operators see only their
   own slots and queue.
4. **Atomic booking** — `findOneAndUpdate({_id, status:"Available"}, …)`; a
   concurrent loser gets `409 SLOT_CONFLICT`.
5. **Payments** — a redirect is never proof; `val_id` is re-verified against the
   SSLCommerz validator endpoint, amount/currency are cross-checked, callbacks
   are idempotent, and one payment confirms exactly one appointment.

### Authentication & the mandatory JWT middleware

Better Auth is mounted **once**, inside Express at `/api/auth`, with the MongoDB
adapter. Its default session is a **database session** with an opaque
`session_token` cookie — it is **not** a JWT. The JWT plugin adds a real signed
token layer:

```
browser ── cookie ──► GET /api/auth/token ──► { token }   (JWT plugin, JWKS/EdDSA)
browser ── Bearer ──► /api/v1/* ──► auth.api.verifyJWT ──► DB role lookup ──► 401/403
browser ── cookie ──► /api/v1/* ──► server-side getToken ─► verifyJWT ──► 401/403
```

`requireAuth` therefore never assumes a session cookie *is* a JWT. It either
verifies a Bearer JWT directly or exchanges the session cookie for a JWT via
Better Auth before verifying it. The role is always re-read from MongoDB.
Cookie caching is disabled so sign-out revokes access immediately.

- Password policy (6+ chars, upper + lower) is enforced in Better Auth's
  `password.hash` — the same code path for sign-up and password reset.
- Public sign-up can request `USER` or `OPERATOR`; `validateUserInfo` forces
  everything else (including `ADMIN`) to `USER`.
- `npm run seed:admin` provisions `admin@caresync.com` server-side (`ADMIN_EMAIL`
  / `ADMIN_PASSWORD` override it).
- Google OAuth activates automatically when `GOOGLE_CLIENT_ID` and
  `GOOGLE_CLIENT_SECRET` are set; OAuth accounts are always `USER`.

---

## API surface

Base: `/api/v1` · Health: `/api/health` · Auth: `/api/auth` (Better Auth + JWT plugin)

| Method | Path | Access |
|---|---|---|
| GET | `/operators`, `/operators/featured`, `/operators/:id` | public |
| GET | `/departments`, `/departments/:id`, `/reviews`, `/slots` | public |
| POST | `/tickets` | public contact form |
| POST/PATCH | `/operators`, `/operators/me`, `/slots`, `/verification/submit` | operator |
| GET/POST/PATCH | `/appointments`, `/payments/initiate`, `/prescriptions`, `/notes`, `/notifications`, `/wishlist`, `/reviews` | patient/operator as appropriate |
| GET/PATCH | `/users`, `/verification`, `/analytics/admin`, `/payments/admin/all`, `/tickets` | admin |
| GET | `/analytics/operator` | operator (Challenge 1) |
| POST | `/payments/callback/{success,fail,cancel}` | gateway, server-verified |

Success: `{success:true, data, meta?}` · Error:
`{success:false, error:{code,message,details?,requestId?}}` — this is the exact
shape the frontend's `unwrapResponse()` consumes.

---

## Verification harness

`scripts/verify-modules.ts` exercises every module against the configured Atlas
database using uniquely named fixtures that it deletes afterwards. It covers
service logic, ownership rejection, strict-schema injection attempts, the
concurrent booking race, aggregation output and HTTP status codes.

```bash
npx tsx scripts/verify-modules.ts                 # all 36 checks
npx tsx scripts/verify-modules.ts --only=core     # user/department/operator/verification
npx tsx scripts/verify-modules.ts --only=booking  # slots/appointments/notifications
npx tsx scripts/verify-modules.ts --only=records  # reviews/prescriptions/notes/.../payment
```

Current result: **36 domain checks + 16 auth checks, exit code 0**.

`npm run verify:auth` registers three real accounts, tests weak-password and
ADMIN-injection rejection, signs in, obtains a JWT from `/api/auth/token`,
checks 401/403 for Patient / Operator / Admin, verifies cross-user appointment
privacy, and confirms logout invalidates the session.

Payment initiation cannot be live-tested until sandbox credentials and a
publicly reachable `PUBLIC_API_URL` are configured; the harness asserts the
fail-closed behaviour (`503 PAYMENT_NOT_CONFIGURED`) and the unique-payment
constraint instead — no fake gateway responses are used.

---

## Environment variables

See `.env.example`. Required: `DATABASE_URL` and `BETTER_AUTH_SECRET` (use
`openssl rand -base64 32`). The server refuses to boot without the auth secret. CORS origins come from `CLIENT_URL` (comma-separated);
`PUBLIC_API_URL` builds SSLCommerz callbacks. `src/config/env.ts` trims all
values and exits on invalid config. **Never commit real secrets.**

## Deployment (Render)

- Build `npm run build`, start `npm start`, health check `/api/health`
- Set `CLIENT_URL` to the Vercel origin and `PUBLIC_API_URL` to the Render origin
- `trust proxy` is set to one hop for correct client IPs and secure cookies
