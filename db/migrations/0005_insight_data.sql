-- InnPilot 0005: InnSight data layer. Imports are reviewed, then approved. Imported
-- figures are never edited: a newer approved batch replaces them, and reversing a
-- batch brings the earlier figures back.

CREATE TABLE room_capacity (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  effective_from date NOT NULL,
  rooms int NOT NULL CHECK (rooms > 0),
  unavailable int NOT NULL DEFAULT 0 CHECK (unavailable >= 0),
  PRIMARY KEY (property_id, effective_from),
  CHECK (unavailable < rooms),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);

CREATE TABLE import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('room_stats','expenses')),
  file_name text NOT NULL,
  file_hash text NOT NULL,
  table_data jsonb NOT NULL,            -- headers and rows as read, kept for review
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','reversed')),
  approval_order bigint,                -- the newest approved batch wins
  record_count int NOT NULL DEFAULT 0,
  uploaded_by uuid REFERENCES users(id),
  approved_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  reversed_at timestamptz,
  UNIQUE (organization_id, property_id, id),
  CHECK (status = 'draft' OR approval_order IS NOT NULL),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);
CREATE SEQUENCE import_approval_order;
CREATE UNIQUE INDEX import_same_file_once ON import_batches (property_id, kind, file_hash) WHERE status = 'approved';

CREATE TABLE daily_room_stats (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  business_date date NOT NULL,
  rooms_sold int NOT NULL CHECK (rooms_sold >= 0),
  room_revenue_cents bigint NOT NULL CHECK (room_revenue_cents >= 0),
  PRIMARY KEY (batch_id, business_date),
  FOREIGN KEY (organization_id, property_id, batch_id) REFERENCES import_batches (organization_id, property_id, id)
);
CREATE INDEX daily_room_stats_date_idx ON daily_room_stats (property_id, business_date);

CREATE TABLE expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  name text NOT NULL,
  UNIQUE (organization_id, property_id, id),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);
CREATE UNIQUE INDEX expense_category_name ON expense_categories (property_id, lower(name));

CREATE TABLE expense_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  category_id uuid NOT NULL,
  period_month date NOT NULL CHECK (extract(day FROM period_month) = 1),
  amount_cents bigint NOT NULL,          -- negative amounts are credits
  FOREIGN KEY (organization_id, property_id, batch_id) REFERENCES import_batches (organization_id, property_id, id),
  FOREIGN KEY (organization_id, property_id, category_id) REFERENCES expense_categories (organization_id, property_id, id)
);
CREATE INDEX expense_entries_month_idx ON expense_entries (property_id, period_month);

CREATE TABLE financial_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  byte_size int NOT NULL CHECK (byte_size BETWEEN 1 AND 5242880),
  sha256 text NOT NULL,
  content bytea NOT NULL,
  uploaded_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, sha256),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);

-- Same tenant isolation as 0004.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['room_capacity','import_batches','daily_room_stats','expense_categories','expense_entries','financial_documents'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (organization_id = current_org()) WITH CHECK (organization_id = current_org())', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON room_capacity, import_batches, expense_categories TO innpilot_app;
GRANT DELETE ON import_batches TO innpilot_app;          -- drafts can be discarded
GRANT SELECT, INSERT ON daily_room_stats, expense_entries TO innpilot_app;
GRANT SELECT, INSERT, DELETE ON financial_documents TO innpilot_app;
GRANT USAGE ON SEQUENCE import_approval_order, expense_entries_id_seq TO innpilot_app;

CREATE FUNCTION keep_approved_batches() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'draft' THEN
    RAISE EXCEPTION 'approved imports are kept; reverse the batch instead' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER import_batches_keep BEFORE DELETE ON import_batches FOR EACH ROW EXECUTE FUNCTION keep_approved_batches();

INSERT INTO permissions (key, description) VALUES ('insight.import','Import financial data and documents');
INSERT INTO role_permissions (role_key, permission_key)
SELECT r, 'insight.import' FROM unnest(ARRAY['org_owner','property_owner','general_manager','finance']) AS r;
