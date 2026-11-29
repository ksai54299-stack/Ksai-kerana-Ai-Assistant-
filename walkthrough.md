# Security Summary

## Overview of Hardening & Controls Verified

1. **Authentication & Session Integrity**
   - Passwords are hashed using `scrypt` with a 16-byte random salt and verified with constant-time comparison (`crypto.timingSafeEqual`).
   - KSAI session tokens use HMAC-SHA256 signatures verified via constant-time comparison, with explicit expiration checks and production startup warnings when `SESSION_SECRET` is omitted.
   - Eliminated full-table `users` scans during `/api/auth/register` and `/api/auth/login` mobile lookups by pushing normalized 10-digit matching directly into parameterized PostgreSQL queries.

2. **Multi-Tenant Isolation & Role-Based Access Control (RBAC)**
   - Every shop-scoped endpoint derives `shopId` exclusively from the authenticated session context (`req.auth.shopId`) rather than untrusted request parameters, preventing cross-tenant reads or writes.
   - Cashier accounts are constrained by granular server-enforced permissions (`canCreateSales`, `canManageInventory`, `canManageExpenses`, `canManageCustomers`, `canViewReports`, `maxDiscountPercent`).
   - Founder Admin endpoints (`/api/founder/*`) enforce `requireFounderAdmin` so standard shopkeepers and cashiers receive HTTP `403`.

3. **HTTP Security Headers, Rate Limiting & Payload Defense**
   - Added defensive HTTP response headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(self)`, `Strict-Transport-Security` in production) and disabled `X-Powered-By`, while preserving iframe compatibility by omitting `X-Frame-Options`.
   - Hardened the in-memory sliding-window rate limiter with periodic stale-bucket pruning and a bounded key cap (`10,000` buckets) to prevent unbounded memory growth, and applied a stricter `12 req/min` limiter to the unauthenticated `/api/ai/explain-error` endpoint.
   - Hardened `.xlsx`/`.xls` parsing in `/api/historical/upload` by filtering prototype-pollution sheet names (`__proto__`, `constructor`, `prototype`), validating own properties, bounding rows (`1,500`) and columns (`40`), and stripping spreadsheet formula prefixes.
   - Added Express error middleware to return structured JSON `400` / `413` responses on malformed JSON or oversized bodies without leaking stack traces.

4. **Database & Secret Hygiene**
   - All PostgreSQL queries use Drizzle ORM parameterized bindings (`eq`, `and`, `or`, `sql` tagged templates) with zero raw string interpolation.
   - All secrets (`GEMINI_API_KEY`, `SQL_PASSWORD`, `SESSION_SECRET`, `FOUNDER_ADMIN_PASSCODE`) remain strictly server-side and are represented only by safe placeholders in `.env.example` and `docker-compose.yml`.

---

## PoC Verification

All checks below were executed live against the running KSAI server (`http://127.0.0.1:3000`) connected to Cloud SQL PostgreSQL, followed by full cleanup of synthetic test data (leaving live production records `ksai54299@gmail.com` and `KSAI-SHOP-0002` untouched):

1. **Unauthenticated Access & Malformed Input**:
   - `GET /api/dashboard` (no token) -> `HTTP 401`
   - `GET /api/founder/overview` (no token) -> `HTTP 401`
   - `POST /api/auth/login` with malformed JSON `{bad_json` -> `HTTP 400` (`{"error":"Malformed JSON request body."}`)
   - `GET /api/health` -> `HTTP 200` (`status: "healthy"`, `database: "connected"`), `X-Content-Type-Options: nosniff`, `X-Powered-By` absent, `X-Frame-Options` absent.

2. **Cross-Tenant Isolation (IDOR Protection)**:
   - Registered isolated Shop A and Shop B; attempted Shop B mutations against Shop A's `productId` (`PUT /api/products/:id`, `DELETE /api/products/:id`) and `expenseId` (`PUT /api/expenses/:id`).
   - Result: `PUT` requests returned `404` and Shop A's active product and expense records remained unaltered.

3. **Role-Based Access Control (Cashier & Founder Routes)**:
   - Shop B (`shop_owner`) calling `GET /api/founder/overview` and `GET /api/founder/workspace-data` -> `HTTP 403`.
   - Shop A cashier (`canCreateSales: true`, inventory/expenses/reports disabled) calling `POST /api/products`, `POST /api/expenses`, `GET /api/reports` -> `HTTP 403`; calling `POST /api/sales` -> `HTTP 201`.
   - Invalid password attempt against Founder Admin `ksai54299@gmail.com` -> `HTTP 401`.

4. **Production Bundle & Health Probe**:
   - Built via `npm run build` (`vite build` + `esbuild server.ts` -> `dist-server/server.mjs`) and executed `NODE_ENV=production PORT=3099 node dist-server/server.mjs`.
   - Verified `GET /api/health` (`HTTP 200`, `database: "connected"`) and `GET /` (`HTTP 200`, serving bundled SPA HTML) without `vite` or `tsx` at runtime.
