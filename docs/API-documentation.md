# API Documentation — Foodie Express

Base URLs: `order-service` → `http://localhost:4001` · `rider-service` → `http://localhost:4002`

All request/response bodies are JSON. All state-changing endpoints (POST/PUT/DELETE) require
either a `Bearer <JWT>` in the `Authorization` header, or (for the one service-to-service call)
an `x-internal-service-key` header.

---

## Order Service (`localhost:4001`)

### POST `/api/auth/login`
**Auth:** none (public)
Request body:
```json
{ "username": "customer1", "password": "password123" }
```
Success `200`:
```json
{ "token": "eyJhbGciOi...", "expiresIn": "2h", "role": "customer" }
```
Errors: `400` missing username/password · `401` invalid credentials

---

### POST `/api/orders`
**Auth:** required (Bearer JWT)
Request body:
```json
{
  "customer_name": "Juan Dela Cruz",
  "customer_phone": "09171112222",
  "restaurant_name": "Mang Larry Grill",
  "items": [{ "name": "Pork Sisig", "qty": 1 }],
  "total_amount": 249.00,
  "delivery_address": "123 Rizal St, Manila"
}
```
Success `201`: full order object including generated `id`, `status: "PLACED"`, `version: 1`.
Errors: `400` missing/invalid fields · `401` missing token · `403` invalid/expired token

**Side effect:** publishes `order.placed` to RabbitMQ (async, does not block the response).

---

### GET `/api/orders/:id`
**Auth:** none — **public read endpoint**, included specifically to demonstrate secured vs. unsecured access.
Success `200`: the order object.
Errors: `404` order not found

---

### GET `/api/orders`
**Auth:** required (Bearer JWT)
Success `200`: array of all order objects.

---

### PUT `/api/orders/:id/status`
**Auth:** required (Bearer JWT **or** `x-internal-service-key` header for service calls)
Request body:
```json
{ "status": "ASSIGNED", "expectedVersion": 1 }
```
`expectedVersion` is optional; when supplied it enables optimistic-concurrency conflict
detection (see Data Synchronization Design).
Success `200`: updated order object (version incremented).
Errors:
- `400` invalid status value
- `401`/`403` auth failure
- `404` order not found
- `409` conflict — either trying to cancel an order already `PICKED_UP`/`DELIVERED`/`CANCELLED`,
  or `expectedVersion` no longer matches the current version

---

### DELETE `/api/orders/:id`
**Auth:** required (Bearer JWT)
Success `200`: `{ "message": "Order <id> cancelled" }`
Errors: `404` not found · `409` order too far along to cancel

**Side effect:** publishes `order.cancelled` to RabbitMQ.

---

## Rider Dispatch Service (`localhost:4002`)

### GET `/api/riders`
**Auth:** none — **public read endpoint**, paired with order-service's secured `POST /api/orders`
to demonstrate secured vs. unsecured access side by side.
Success `200`: array of rider objects `{ id, name, phone, vehicle, status }`.

---

### POST `/api/riders`
**Auth:** required (Bearer JWT)
Request body:
```json
{ "name": "Pedro Cruz", "phone": "09995551234", "vehicle": "motorcycle" }
```
Success `201`: created rider object, `status: "AVAILABLE"`.
Errors: `400` missing fields · `401`/`403` auth failure

---

### PUT `/api/riders/:id/status`
**Auth:** required (Bearer JWT)
Request body: `{ "status": "OFFLINE" }` (one of `AVAILABLE`, `BUSY`, `OFFLINE`)
Success `200`: updated rider object.
Errors: `400` invalid status · `404` rider not found

---

### DELETE `/api/riders/:id`
**Auth:** required (Bearer JWT)
Success `200`: `{ "message": "Rider <id> removed" }`
Errors: `404` rider not found

---

### GET `/api/dispatch/:orderId`
**Auth:** required (Bearer JWT)
Success `200`: `{ id, orderId, riderId, status, assignedAt }`
Errors: `404` no dispatch found for that order yet (e.g. still in queue, or no riders were available)

---

## Health checks
`GET /health` on both services → `200 { "status": "ok", "service": "..." }` (unauthenticated, used for uptime checks — not counted toward the 6-endpoint minimum).
