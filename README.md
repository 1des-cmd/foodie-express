# Foodie Express — Food Delivery Integration Project

**Course:** PC 24 — System Integration and Architecture
**Domain:** Food delivery platform (Order Service + Rider Dispatch Service + Payment/Notification simulation)

## 1. What this is

Three independently runnable Node.js/Express services that together implement an
end-to-end food-delivery workflow:

```
Customer places an order
        │
        ▼
 Order Service (REST + SQLite)
        │  publishes "order.placed" to RabbitMQ (topic exchange: food_delivery)
        ▼
 ┌───────────────────────┬───────────────────────────┐
 ▼                       ▼
Rider Dispatch Service   Notification Service
(consumes order.placed,  (consumes order.placed,
 assigns rider, calls     simulates payment confirmation
 back to Order Service    SMS; also consumes order.assigned
 to sync status, publishes to send "rider is on the way" SMS)
 order.assigned)
```

This demonstrates the **Publish-Subscribe** pattern (one event, two independent
subscribers) and the **Point-to-Point** pattern (Rider Service's direct REST
callback into Order Service to keep both data stores in sync).

See `/docs` for the full architecture write-up, diagrams, and API documentation.

## 2. Services

| Service | Port | Data store | Role |
|---|---|---|---|
| `order-service` | 4001 | SQLite (`better-sqlite3`) — SQL | Owns orders + users, issues JWTs, publishes events |
| `rider-service` | 4002 | JSON file (`lowdb`) — NoSQL-style | Owns riders + dispatch records, consumes events, calls back to order-service |
| `notification-service` | *(no HTTP port — consumer only)* | none (stateless) | Simulates SMS/payment notifications |

## 3. Prerequisites

- Node.js 18+
- Docker (to run RabbitMQ), **or** a RabbitMQ instance already running locally on port 5672

## 4. Setup & run (each service in its own terminal)

### Step 0 — start RabbitMQ

```bash
docker compose up -d
# Management UI at http://localhost:15672 (guest/guest) — useful for watching
# queues fill up live during the demo.
```

### Step 1 — Order Service

```bash
cd order-service
cp .env.example .env      # edit if needed
npm install
npm start                 # -> http://localhost:4001
```

On first run this seeds two demo users:
- `customer1` / `password123` (role: customer)
- `admin1` / `adminpass123` (role: admin)

### Step 2 — Rider Service

```bash
cd rider-service
cp .env.example .env      # JWT_SECRET and INTERNAL_SERVICE_KEY must match order-service's .env
npm install
npm start                 # -> http://localhost:4002
```

On first run this seeds two demo riders (`rider_001`, `rider_002`).

### Step 3 — Notification Service

```bash
cd notification-service
cp .env.example .env
npm install
npm start                 # no HTTP port; just logs to console
```

## 5. Try the end-to-end workflow

```bash
# 1. Log in to get a JWT
curl -X POST http://localhost:4001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"customer1","password":"password123"}'
# -> copy the "token" value from the response

# 2. Place an order (state-changing -> requires the token)
curl -X POST http://localhost:4001/api/orders \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{
    "customer_name": "Juan Dela Cruz",
    "customer_phone": "09171112222",
    "restaurant_name": "Mang Larry Grill",
    "items": [{"name":"Pork Sisig","qty":1}],
    "total_amount": 249.00,
    "delivery_address": "123 Rizal St, Manila"
  }'
# -> note the "id" (e.g. ord_xxxxx) in the response

# 3. Watch the terminals:
#    - order-service logs "[producer] Published order.placed"
#    - rider-service logs it assigned a rider and synced status back
#    - notification-service logs simulated SMS/payment notifications

# 4. Confirm the dispatch record was created (secured endpoint)
curl http://localhost:4002/api/dispatch/<ORDER_ID> \
  -H "Authorization: Bearer <TOKEN>"

# 5. Confirm the order status updated via the sync-back call (public read endpoint)
curl http://localhost:4001/api/orders/<ORDER_ID>
```

Full Postman collection with every endpoint (success + failure cases) is in
`/postman/foodie-express.postman_collection.json`.

## 6. Project structure

```
foodie-express/
├── docker-compose.yml          # RabbitMQ
├── order-service/
├── rider-service/
├── notification-service/
├── docs/                       # architecture diagrams, API docs, security & sync design
└── postman/                    # exported Postman collection
```

## 7. Known limitations

- SQLite and the lowdb JSON file are used instead of full MySQL/MongoDB servers so the
  project runs anywhere with zero external DB setup; swapping in real MySQL/MongoDB
  would only require changing `db.js` in each service.
- Rider assignment logic is "first available rider" rather than location-based
  optimization, since dispatch optimization is out of scope for this course.
- No real SMS/payment gateway is called; both are simulated per the assignment's
  "payment simulation" allowance.
