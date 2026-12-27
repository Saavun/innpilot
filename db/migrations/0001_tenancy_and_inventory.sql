-- InnPilot 0001: tenancy, access control, property and room inventory.
-- Conventions: uuid keys, money in integer minor units (cents), timestamps in UTC.
-- Every tenant table carries organization_id, and child rows reference parents with
-- composite (organization_id, id) keys, so a row can never point into another tenant.

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  full_name text NOT NULL,
  password_hash text NOT NULL,          -- argon2id, never a plain password
  mfa_secret_encrypted bytea,
  failed_login_count int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  disabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

CREATE TABLE user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,     -- only a hash of the session token is stored
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  name text NOT NULL,
  address_line1 text, address_line2 text, city text, region text, postal_code text,
  country char(2) NOT NULL DEFAULT 'US',
  time_zone text NOT NULL,              -- IANA name, e.g. America/Chicago
  currency char(3) NOT NULL DEFAULT 'USD',
  business_day_cutoff time NOT NULL DEFAULT '03:00',
  check_in_time time NOT NULL DEFAULT '15:00',
  check_out_time time NOT NULL DEFAULT '11:00',
  current_business_date date NOT NULL,
  settings jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id)
);

CREATE TABLE roles (
  key text PRIMARY KEY,
  name text NOT NULL
);
CREATE TABLE permissions (
  key text PRIMARY KEY,
  description text NOT NULL
);
CREATE TABLE role_permissions (
  role_key text NOT NULL REFERENCES roles(key),
  permission_key text NOT NULL REFERENCES permissions(key),
  PRIMARY KEY (role_key, permission_key)
);

-- property_id NULL means the role applies to every property in the organization.
CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  property_id uuid,
  user_id uuid NOT NULL REFERENCES users(id),
  role_key text NOT NULL REFERENCES roles(key),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);
CREATE UNIQUE INDEX memberships_active_unique ON memberships
  (organization_id, user_id, coalesce(property_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE revoked_at IS NULL;

CREATE TABLE room_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  max_occupancy int NOT NULL CHECK (max_occupancy > 0),
  bed_configuration text,
  accessible boolean NOT NULL DEFAULT false,
  base_rate_cents bigint NOT NULL CHECK (base_rate_cents >= 0),
  amenities text[] NOT NULL DEFAULT '{}',
  archived_at timestamptz,
  UNIQUE (organization_id, property_id, id),
  UNIQUE (property_id, code),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);

CREATE TABLE rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  number text NOT NULL,
  building text,
  floor text,
  -- Occupancy and cleanliness are separate facts; the UI combines them ("Vacant Dirty").
  occupancy text NOT NULL DEFAULT 'vacant' CHECK (occupancy IN ('vacant','occupied')),
  cleanliness text NOT NULL DEFAULT 'clean' CHECK (cleanliness IN ('dirty','cleaning','clean','inspected')),
  service_state text NOT NULL DEFAULT 'in_service' CHECK (service_state IN ('in_service','out_of_service','out_of_order')),
  archived_at timestamptz,
  UNIQUE (organization_id, property_id, id),
  UNIQUE (property_id, number),
  UNIQUE (organization_id, property_id, room_type_id, id),
  FOREIGN KEY (organization_id, property_id, room_type_id)
    REFERENCES room_types (organization_id, property_id, id)
);

-- One row per room type per night. The CHECK is what stops overselling: two
-- transactions selling the last room both update this row, the second waits for
-- the first and then fails the constraint.
CREATE TABLE room_type_inventory (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  stay_date date NOT NULL,
  total int NOT NULL CHECK (total >= 0),
  blocked int NOT NULL DEFAULT 0 CHECK (blocked >= 0),
  sold int NOT NULL DEFAULT 0 CHECK (sold >= 0),
  overbook_limit int NOT NULL DEFAULT 0 CHECK (overbook_limit >= 0),
  PRIMARY KEY (room_type_id, stay_date),
  FOREIGN KEY (organization_id, property_id, room_type_id)
    REFERENCES room_types (organization_id, property_id, id),
  CONSTRAINT no_oversell CHECK (sold + blocked <= total + overbook_limit)
);

-- Adding or retiring a room changes tonight's and future stock.
CREATE FUNCTION rooms_inventory_total() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE room_type_inventory i
     SET total = (SELECT count(*) FROM rooms r WHERE r.room_type_id = i.room_type_id AND r.archived_at IS NULL)
    FROM properties p
   WHERE p.id = i.property_id AND i.stay_date >= p.current_business_date
     AND i.room_type_id IN (NEW.room_type_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.room_type_id END);
  RETURN NULL;
END $$;
CREATE TRIGGER rooms_inventory_total AFTER INSERT OR UPDATE OF room_type_id, archived_at ON rooms
  FOR EACH ROW EXECUTE FUNCTION rooms_inventory_total();
