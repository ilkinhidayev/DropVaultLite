-- DropVault Lite schema. See docs/architecture.md section 4.
-- All times are timestamptz (UTC). All money is whole cents.
-- No column default uses the database clock: the application writes every timestamp from its Clock.

CREATE TABLE players (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username      text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name  text NOT NULL
);

CREATE TABLE sessions (
  token      text PRIMARY KEY,
  player_id  uuid NOT NULL REFERENCES players (id),
  created_at timestamptz NOT NULL
);

CREATE TABLE games (
  id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE
);

CREATE TABLE offers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id     uuid NOT NULL REFERENCES games (id),
  name        text NOT NULL,
  category    text NOT NULL CHECK (category IN ('currency_pack', 'skin', 'bundle')),
  price_cents integer NOT NULL CHECK (price_cents > 0),
  opens_at    timestamptz NOT NULL,
  stock_total integer NOT NULL CHECK (stock_total >= 0),
  reserved    integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  sold        integer NOT NULL DEFAULT 0 CHECK (sold >= 0),
  -- Last line of defense: the database refuses to oversell even if code is wrong.
  CONSTRAINT offers_no_oversell CHECK (reserved + sold <= stock_total)
);

CREATE TABLE reservations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id    uuid NOT NULL REFERENCES offers (id),
  player_id   uuid NOT NULL REFERENCES players (id),
  quantity    integer NOT NULL CHECK (quantity BETWEEN 1 AND 3),
  status      text NOT NULL CHECK (status IN ('active', 'confirmed', 'failed', 'expired')),
  created_at  timestamptz NOT NULL,
  -- Written once at creation and never changed, so a reservation cannot be extended.
  expires_at  timestamptz NOT NULL,
  resolved_at timestamptz
);

-- An order exists only after a succeeded webhook. One order per reservation is
-- the second guard against duplicate webhooks.
CREATE TABLE orders (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL UNIQUE REFERENCES reservations (id),
  amount_cents   integer NOT NULL CHECK (amount_cents > 0),
  status         text NOT NULL CHECK (status IN ('confirmed', 'refund_needed')),
  created_at     timestamptz NOT NULL
);

-- Every webhook already handled. The primary key is how a duplicate is recognized.
CREATE TABLE webhook_events (
  event_id       text PRIMARY KEY,
  reservation_id uuid NOT NULL,
  result         text NOT NULL CHECK (result IN ('succeeded', 'failed')),
  received_at    timestamptz NOT NULL
);

CREATE INDEX offers_opens_at_idx ON offers (opens_at);
CREATE INDEX offers_game_id_idx ON offers (game_id);
CREATE INDEX offers_category_idx ON offers (category);
CREATE INDEX reservations_player_created_idx ON reservations (player_id, created_at DESC);
-- For releasing overdue holds and for the available-units calculation.
CREATE INDEX reservations_active_expiry_idx ON reservations (offer_id, expires_at) WHERE status = 'active';
