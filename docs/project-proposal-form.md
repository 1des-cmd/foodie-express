# Project Proposal Form — Deliverable A

**Course:** PC 24 — System Integration and Architecture
**Group name / number:** _______________
**Members:** _______________________________________________

## 1. Domain
Food delivery platform — "Foodie Express."

## 2. Problem statement
Customers need to place food orders online and have them automatically routed to an
available delivery rider, with the customer notified at each key step, without the
storefront/order flow being slowed down by notification or dispatch processing.

## 3. Planned feature list
- Customer authentication via JWT (login only; registration seeded for demo)
- Place, view, update status, and cancel orders (Order Service)
- Register riders, update rider availability, view dispatch status (Rider Service)
- Automatic rider assignment triggered by order placement (async, via message queue)
- Simulated payment confirmation and SMS notifications (Notification Service)
- Conflict handling when an order is cancelled mid-dispatch

## 4. Planned architecture style
Event-driven microservices — three services (Order Service, Rider Dispatch Service,
Notification Service) connected via RabbitMQ (async) and one direct REST call (sync).

## 5. Planned integration patterns
1. **Publish-Subscribe** — RabbitMQ topic exchange fanning `order.placed` out to two
   independent consumer queues.
2. **Point-to-Point** — Rider Service's direct REST callback to Order Service to sync
   order status.

## 6. Team roles (fill in before submission)
| Member | Primary ownership |
|---|---|
| _______________ | Order Service (REST API, SQLite, JWT issuing, producer) |
| _______________ | Rider Dispatch Service (REST API, lowdb, consumer, producer, sync-back call) |
| _______________ | Notification Service, RabbitMQ setup/docker-compose, Postman collection |
| _______________ | Documentation, diagrams, testing evidence, presentation coordination |

## 7. Instructor approval
Approved by: _______________  Date: _______________
