CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text UNIQUE NOT NULL CHECK(email=lower(email)),
 password_hash text NOT NULL,
 role text NOT NULL DEFAULT 'CUSTOMER' CHECK(role IN ('CUSTOMER','ADMIN')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES users,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 revoked_at timestamptz
);
CREATE TABLE refresh_tokens (
 digest text PRIMARY KEY,
 session_id uuid NOT NULL REFERENCES sessions,
 consumed_at timestamptz
);
CREATE INDEX refresh_session ON refresh_tokens(session_id);
CREATE TYPE order_status AS ENUM ('PENDING','CONFIRMED','PROCESSING','SHIPPED','DELIVERED','CANCELLED');
CREATE TABLE orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_id uuid NOT NULL REFERENCES users,
 creator_id uuid NOT NULL REFERENCES users,
 idempotency_key varchar(128) NOT NULL,
 status order_status NOT NULL DEFAULT 'PENDING',
 version int NOT NULL DEFAULT 1 CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(customer_id,idempotency_key)
);
CREATE INDEX order_listing ON orders(customer_id,created_at DESC,id);
CREATE TABLE order_items (
 order_id uuid REFERENCES orders,
 product_id varchar(64),
 quantity int NOT NULL CHECK(quantity>0),
 PRIMARY KEY(order_id,product_id)
);
CREATE TABLE order_status_history (
 order_id uuid REFERENCES orders,
 version int CHECK(version>0),
 actor_id uuid NOT NULL REFERENCES users,
 previous_status order_status,
 status order_status NOT NULL,
 reason text,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(order_id,version),
 CHECK ((version=1)=(previous_status IS NULL)),
 CHECK(status <> 'CANCELLED' OR (reason IS NOT NULL AND length(trim(reason))>0))
);
