# System design

## Follow a purchase through the service

Imagine Alice buys two keyboards. Her client chooses a unique key for this purchase and keeps it until the outcome is known. The customer ID comes from the authenticated session. When an administrator places the purchase on her behalf, the admin supplies Alice’s ID and the system records the administrator as the actor.

```mermaid
flowchart TD
  C[HTTP client] --> R[Fastify route]
  R --> H[Rate limit and session checks]
  H --> V[Schema validation and role guard]
  V --> K[Controller]
  K --> S[Service and lifecycle rules]
  S --> Q[Repository]
  Q --> P[(PostgreSQL)]
  S --> E[Central error handler]
  K --> J[Response schema]
```

| Place to read | Responsibility |
| --- | --- |
| [App](../src/app.ts) and [server](../src/server.ts) | Compose plugins, route prefixes, security limits and storage. Start the listener and drain connections on shutdown. |
| [Authentication middleware](../src/middlewares/authenticate.ts) | Verify the access JWT and active session. Resolve the current user role from PostgreSQL. |
| [Order routes](../src/modules/orders/orders.routes.ts) and [schemas](../src/modules/orders/orders.schemas.ts) | Bind URLs to controllers, declare request constraints, response fields and admin guards. |
| [Order controller](../src/modules/orders/orders.controller.ts) | Read the key and body, call the service and choose 201 or 200. |
| [Order service](../src/modules/orders/orders.service.ts) | Check ownership, detect duplicate lines, coordinate a transaction, compare retry payloads and enforce transitions. |
| [Order repository](../src/modules/orders/orders.repository.ts) | Execute parameterized queries using the connection the service supplies. |
| [Transaction helper](../src/plugins/database.ts) | Commit successful work or roll back failures. Discard the connection if rollback fails. |
| [Error handler](../src/middlewares/errors.ts) | Return a consistent error code, message and request ID without exposing SQL or stack traces. |

The auth module uses the same route, controller, service and repository split. The administrator and customer paths share the order service so both obey the same invariants.

## Six tables and two identities

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : owns
  SESSIONS ||--o{ REFRESH_TOKENS : rotates
  USERS ||--o{ ORDERS : owns
  USERS ||--o{ ORDERS : creates
  ORDERS ||--|{ ORDER_ITEMS : contains
  ORDERS ||--|{ ORDER_STATUS_HISTORY : records
  USERS ||--o{ ORDER_STATUS_HISTORY : acts
```

The [migration](../db/migrations/001_core.sql) is the authoritative schema. A user may own many orders. The creator is retained even if another authorized actor retries. Each session holds its absolute expiry and revocation time. The refresh token table retains digests and consumption timestamps to detect reuse.

Each order stores one current state and version for efficient reads. Its immutable items have a composite primary key on order and product. History has one record per order version, including version 1 with a null previous status. The API offers no item edits or history updates.

## What happens during a race

```mermaid
sequenceDiagram
  participant A as Customer
  participant B as Admin for customer
  participant DB as PostgreSQL
  A->>DB: Insert owner and key
  B->>DB: Insert same owner and key
  Note over B,DB: Unique index waits for A
  A->>DB: Save items and initial history
  A->>DB: Commit
  DB-->>A: Created (201)
  DB-->>B: Conflict skipped insert
  B->>DB: Read committed order in a new statement
  DB-->>B: Same items (200) or conflict (409)
```

The database enforces one row per owner and key. If A rolls back, B may become the creator. If A commits, the second statement in B sees the winning row under [Read Committed isolation](https://www.postgresql.org/docs/current/transaction-iso.html). The service compares a map of product IDs and quantities so JSON whitespace and line order do not matter.

Malformed data fails before insertion. A crash before commit leaves no partial order. A crash after commit can hide the response from the client. Retrying with the same key resolves that uncertainty. The guarantee lasts while the order exists. A different key represents a new purchase.

## Order lifecycle

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> CONFIRMED
  CONFIRMED --> PROCESSING
  PROCESSING --> SHIPPED
  SHIPPED --> DELIVERED
  PENDING --> CANCELLED
  CONFIRMED --> CANCELLED
  PROCESSING --> CANCELLED : Admin only
  CANCELLED --> [*]
  DELIVERED --> [*]
```

Only administrators advance the main path. Owners may cancel before processing. Admins may also cancel during processing. Every cancellation needs a reason. The API preserves the cancelled order and its key. For a corrected purchase, cancel where permitted and use a fresh key.

**Why versions matter.** Two admins see version 2. One starts processing while the other cancels. The update matches the ID, old status and expected version. Only one update can move version 2 to 3. The losing client gets a conflict and must reload. If the history insert fails, the update rolls back. The [integration tests](../tests/integration/api.test.ts) force that failure inside a dedicated test database.

**How this differs from retry handling.** The creation key answers whether this purchase already exists. The version answers whether the order has changed since the caller read it. An uncertain cancellation result calls for a fresh GET before another change. Replaying creation returns the current state and never reopens a cancelled order.
