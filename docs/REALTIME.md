# Socket.IO notification transport

The existing PostgreSQL inbox remains the source of truth. This milestone adds no database migration. REST authorization, cursor pagination and membership filters remain in effect.

## Authentication and protocol

1. An authenticated POST to `/notifications/connection` returns `{ ticket, expiresAt }` with `Cache-Control: no-store`.
2. The ticket is valid for a handshake for at most 60 seconds. It uses a domain-separated signing key and audience/issuer, cannot authorize REST, and cannot extend the original 15-minute session.
3. Connect to namespace `/notifications`, Engine.IO path `/socket.io`, using WebSocket transport and `auth: { ticket }`. Do not put credentials in query strings or URLs.
4. The server validates the browser Origin against `FRONTEND_ORIGIN` (default `http://localhost:3000`), verifies the ticket and current user, and assigns its own `recipient:<userId>` room. There is no client-controlled join/subscribe API.
5. `notifications:changed` carries only `{ version: 1 }`. Fetch the authorized REST inbox to reconcile. `notifications:session-expired` ends the connection at the original session deadline. Reconnects must obtain a fresh ticket.

Mention creation, addition/removal, comment deletion and read/read-all writes emit refresh hints only after successful database writes. Workspace hints recheck current recipient membership. Self mentions are excluded. Read-state hints synchronize the recipient's tabs. Hints contain no notification text, task/workspace IDs or room names.

## Hosting

Run NestJS on a long-running Node.js host with WebSocket upgrades enabled on `/socket.io/`. Match `FRONTEND_ORIGIN` to the exact browser origin, including scheme and non-default port. Use HTTPS/WSS in production and preserve the existing JWT secret; rotating it invalidates sessions and tickets. The Next.js host proxies only the HTTP ticket request; browsers connect directly to the public NestJS endpoint. Never place database credentials or session signing keys in public variables.

The current adapter supports **one backend process**. Before running multiple replicas/workers, add and validate a shared Socket.IO adapter/broker and cross-instance delivery tests; a load balancer alone does not share rooms or events. WebSocket-only transport avoids polling affinity requirements but does not solve cross-instance broadcasting.

Hints are best effort, not a durable event stream or exactly-once delivery. Persisted notifications survive disconnects; frontend connect/reconnect/focus and manual refresh reconcile them. A crash after commit but before emitting a hint can delay an update until reconciliation. No connection-state recovery is enabled, so authorization always runs on reconnect. No email, push-to-device, or presence feature is implied.

## Validation

After `npm run build`, `npm run test:realtime` exercises real authenticated handshakes with an isolated in-memory data fixture, recipient/origin/session boundaries, post-commit delivery and denied writes. `npm test` includes the existing full API suite and new real database/socket flow using CI's disposable PostgreSQL. `node scripts/realtime-smoke.cjs` runs the focused database/socket flow using explicitly supplied isolated test environment variables. Never run fixture tests against production.

The frontend has its own Socket.IO and HTTP fixtures, independent builds/type/lint checks, and browser coverage. Running the backend smoke runner with `FRONTEND_URL` and `FRONTEND_E2E_ROOT` also validates the HTTP-only-cookie proxy and live multi-account browsers locally against an isolated database. This does not add any cross-repository checkout or credential requirement to GitHub Actions.

Protocol decisions follow the official [NestJS gateway guidance](https://docs.nestjs.com/websockets/gateways), [Socket.IO authentication middleware](https://socket.io/docs/v4/middlewares/) and [delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/). Reconcile persisted state explicitly because disconnected server-to-client hints are not replayed by default.
