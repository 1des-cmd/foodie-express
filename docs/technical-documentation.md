# Technical Documentation — Foodie Express

## 1. Architecture style

**Event-driven microservices.** Three independently deployable services communicate via a
combination of synchronous REST (for direct client-facing operations and one internal
sync-back call) and asynchronous messaging (for cross-service side effects that shouldn't
block the customer's request). This was chosen over a monolith because:

- **Independent deployment/scaling** — the Rider Service can be scaled up during dinner rush
  independently of Order Service.
- **Fault isolation** — if Notification Service is down, orders can still be placed and
  riders still get dispatched; notifications simply queue up and retry.
- **Non-blocking checkout** — the customer gets an instant `201` response the moment the
  order is saved; rider assignment and SMS sending happen after, in the background.

## 2. Integration patterns applied

### Pattern 1 — Publish-Subscribe
Order Service publishes `order.placed` to a single RabbitMQ **topic exchange**
(`food_delivery`). Two separate, durable queues are bound to that routing key:
`rider_service.order_events` and `notification_service.order_events`. Order Service has
no knowledge of who (or how many services) consume the event — this is the defining trait
of Publish-Subscribe, and it lets us add a fourth consumer later (e.g. an analytics service)
with zero changes to Order Service.

### Pattern 2 — Point-to-Point
After Rider Service assigns a rider, it must tell Order Service the order is now `ASSIGNED`.
This is done via a **direct, synchronous REST call** (`PUT /api/orders/:id/status`) rather
than another async message, because the rider-service needs to know immediately whether the
update succeeded or conflicted (e.g. the order was cancelled in the meantime) so it can roll
back its own local dispatch record. Point-to-Point is appropriate here because it's a single,
known sender and receiver with an immediate response requirement — unlike the fan-out case above.

## 3. Security design

- **Authentication mechanism:** JWT (JSON Web Token), issued by Order Service's
  `POST /api/auth/login`, signed with a shared `JWT_SECRET` (HS256). Rider Service verifies
  the same tokens without a separate login system — a simple form of single sign-on between
  the two services.
- **Password storage:** hashed with bcrypt (`bcryptjs`, cost factor 10); plaintext passwords
  are never stored or logged.
- **Secrets management:** `JWT_SECRET`, `INTERNAL_SERVICE_KEY`, and the RabbitMQ URL are read
  from environment variables via `.env` files (each service ships a `.env.example`, and real
  `.env` files are git-ignored — never committed).
- **Service-to-service auth:** the Rider Service → Order Service callback uses a separate
  shared secret (`x-internal-service-key` header) instead of a user JWT, since no end user
  is involved in that call — this avoids impersonating a customer for an internal operation.
- **Secured vs. unsecured comparison (required by rubric):**
  - Unsecured: `GET /api/orders/:id` and `GET /api/riders` — read-only, no sensitive
    mutation risk.
  - Secured: every POST/PUT/DELETE on both services returns `401` with no token and `403`
    with an invalid/expired token, before any business logic runs.

## 4. Data synchronization design

Two independent data stores must stay consistent:
- **Order Service** — SQLite (`orders` table), source of truth for order status.
- **Rider Service** — lowdb JSON (`dispatches` collection), tracks which rider is
  handling which order.

**Synchronization approach:** event-driven synchronization with a synchronous
confirmation step. Order Service is the system of record; Rider Service reacts to
`order.placed`/`order.cancelled` events and then pushes its own state change back to
Order Service via `PUT /api/orders/:id/status`, using an **optimistic-concurrency check**
(`expectedVersion` compared against the row's `version` column) to detect if the order
changed underneath it.

**Conflict scenario demonstrated:** a customer cancels an order (`DELETE /api/orders/:id`)
at nearly the same moment Rider Service is processing the `order.placed` event for that same
order.
1. Order Service marks the order `CANCELLED` and publishes `order.cancelled`.
2. Rider Service (unaware yet) assigns a rider and calls `PUT .../status` with `ASSIGNED`.
3. Order Service rejects the update with `409 Conflict` because the order is already in a
   locked state (`CANCELLED` is in `LOCKED_FOR_CANCEL`).
4. Rider Service catches the `409`, **rolls back** its local dispatch record
   (`status: "ROLLED_BACK_CANCELLED"`) and frees the rider (`status: "AVAILABLE"`) again.

This is eventual consistency in practice: the two stores briefly disagree (Rider Service
thinks a rider is assigned) but converge back to a correct shared state once the conflict
response is handled.

## 5. Error handling & simulated downstream failure

- **Invalid input:** every POST/PUT validates required fields and enum values → `400`.
- **Missing resource:** `404` on unknown order/rider/dispatch IDs.
- **Unauthorized access:** `401` (no token) vs `403` (bad/expired token) are distinguished
  correctly per HTTP semantics.
- **Simulated downstream failure #1 — no riders available:** if all riders are `BUSY`/`OFFLINE`
  when `order.placed` arrives, Rider Service's consumer throws, and the message is retried
  (up to 3 times, tagged via an `x-retry-count` header) before being dropped/dead-lettered —
  demonstrating graceful degradation instead of losing the event.
- **Simulated downstream failure #2 — notification delivery:** Notification Service randomly
  fails simulated SMS sends (`SIMULATED_SMS_FAILURE_RATE` in `.env`) to exercise the same
  retry/dead-letter path independently of Rider Service.
- **Broker unavailable:** if RabbitMQ itself is unreachable when Order Service tries to
  publish, `publishEvent()` logs the failure and returns `false` rather than throwing — the
  customer's order is still saved and the `201` response still succeeds (the workflow
  degrades gracefully rather than failing the whole request).

## 6. Testing evidence

- `postman/foodie-express.postman_collection.json` exercises all endpoints across both
  services, with **at least one success and one failure case per endpoint** (missing
  auth, invalid input, not-found, and conflict scenarios are all included).
- Manual test procedure and expected terminal output for the async flow are documented in
  the root `README.md`, Section 5.
- *(Add your own Postman "Run" screenshots and RabbitMQ Management UI screenshots here
  before final submission — capture the exchange/queue message-rate graphs during a live
  run to show messages actually flowing.)*

## 7. Known limitations

See `README.md` Section 7.
