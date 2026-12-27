-- InnPilot 0003: folios, payments, night audit, housekeeping, maintenance, audit trail.

CREATE TABLE tax_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  name text NOT NULL,
  applies_to text NOT NULL CHECK (applies_to IN ('room','fee','food_beverage','other')),
  percent numeric(9,6) CHECK (percent >= 0),     -- e.g. 8.875000, set per property
  flat_cents bigint CHECK (flat_cents >= 0),     -- per night or per charge
  effective_from date NOT NULL,
  effective_to date,
  CHECK ((percent IS NULL) <> (flat_cents IS NULL)),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);

CREATE TABLE folios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  reservation_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  closed_at timestamptz,
  UNIQUE (organization_id, property_id, id),
  FOREIGN KEY (organization_id, property_id, reservation_id) REFERENCES reservations (organization_id, property_id, id)
);

-- One append-only ledger. Charges and taxes are positive, payments negative,
-- refunds positive. Balance = SUM(amount_cents). Corrections are new rows.
CREATE TABLE folio_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  folio_id uuid NOT NULL,
  business_date date NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('charge','tax','payment','refund','adjustment')),
  code text NOT NULL,                    -- room, parking, pet_fee, card, cash ...
  description text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents <> 0),
  currency char(3) NOT NULL,
  reverses_entry_id uuid UNIQUE REFERENCES folio_entries(id),   -- reverse once only
  reason text,
  idempotency_key text NOT NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, idempotency_key),
  CHECK (entry_type <> 'payment' OR amount_cents < 0 OR reverses_entry_id IS NOT NULL),
  CHECK (entry_type <> 'adjustment' OR reason IS NOT NULL),
  FOREIGN KEY (organization_id, property_id, folio_id) REFERENCES folios (organization_id, property_id, id)
);
CREATE INDEX folio_entries_folio_idx ON folio_entries (folio_id);
CREATE INDEX folio_entries_date_idx ON folio_entries (property_id, business_date);

-- Provider references only. Card numbers and CVV are never stored.
CREATE TABLE payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  folio_id uuid NOT NULL,
  provider text NOT NULL,
  provider_reference text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('authorize','capture','void','refund')),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL CHECK (status IN ('pending','succeeded','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_reference, operation),
  FOREIGN KEY (organization_id, property_id, folio_id) REFERENCES folios (organization_id, property_id, id)
);

CREATE TABLE webhook_events (
  provider text NOT NULL,
  event_id text NOT NULL,                -- duplicate deliveries hit this key
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  payload jsonb NOT NULL,
  PRIMARY KEY (provider, event_id)
);

CREATE TABLE night_audits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  business_date date NOT NULL,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','failed')),
  run_by uuid REFERENCES users(id),
  summary jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (property_id, business_date),   -- one audit per night; retries resume it
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);

CREATE TABLE housekeeping_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  room_id uuid NOT NULL,
  business_date date NOT NULL,
  task_type text NOT NULL CHECK (task_type IN ('checkout','stayover','deep','inspection')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','done','inspected')),
  priority int NOT NULL DEFAULT 0,
  assigned_to uuid REFERENCES users(id),
  completed_by uuid REFERENCES users(id),
  assigned_at timestamptz, started_at timestamptz, completed_at timestamptz, inspected_at timestamptz,
  notes text,
  UNIQUE (room_id, business_date, task_type),
  FOREIGN KEY (organization_id, property_id, room_id) REFERENCES rooms (organization_id, property_id, id)
);

CREATE TABLE maintenance_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  room_id uuid,
  category text NOT NULL CHECK (category IN ('plumbing','electrical','hvac','furniture','appliances','internet','structural','safety','other')),
  description text NOT NULL,
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  status text NOT NULL DEFAULT 'reported' CHECK (status IN ('reported','assigned','in_progress','waiting_parts','completed','verified')),
  reported_by uuid REFERENCES users(id),
  assigned_to uuid REFERENCES users(id),
  cost_cents bigint CHECK (cost_cents >= 0),
  reported_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id),
  FOREIGN KEY (organization_id, property_id, room_id) REFERENCES rooms (organization_id, property_id, id)
);

CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id),
  property_id uuid,
  user_id uuid REFERENCES users(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  before jsonb,
  after jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);

CREATE TABLE approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  requested_by uuid NOT NULL REFERENCES users(id),
  approved_by uuid REFERENCES users(id),
  action text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (approved_by IS NULL OR approved_by <> requested_by),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);

CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only; post a correcting entry instead', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END $$;
CREATE TRIGGER folio_entries_immutable BEFORE UPDATE OR DELETE ON folio_entries FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER audit_logs_immutable BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER status_history_immutable BEFORE UPDATE OR DELETE ON reservation_status_history FOR EACH ROW EXECUTE FUNCTION forbid_change();
