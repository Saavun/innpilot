-- InnPilot 0002: guests, rates, reservations and the rules that keep availability correct.

CREATE TABLE guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  first_name text NOT NULL,
  last_name text NOT NULL,
  email text,
  phone text,
  country char(2),
  preferences jsonb NOT NULL DEFAULT '{}',
  marketing_opt_in boolean NOT NULL DEFAULT false,
  service_notes text,
  merged_into_id uuid,                  -- duplicates are linked, never deleted
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, merged_into_id) REFERENCES guests (organization_id, id)
);
CREATE INDEX guests_name_idx ON guests (organization_id, lower(last_name), lower(first_name));
CREATE INDEX guests_email_idx ON guests (organization_id, lower(email));
CREATE INDEX guests_phone_idx ON guests (organization_id, phone);

CREATE TABLE rate_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  cancellation_policy text NOT NULL DEFAULT '',
  min_stay int NOT NULL DEFAULT 1 CHECK (min_stay > 0),
  max_stay int CHECK (max_stay >= min_stay),
  active boolean NOT NULL DEFAULT true,
  UNIQUE (organization_id, property_id, id),
  UNIQUE (property_id, code),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);

CREATE TABLE room_rates (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  rate_plan_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  stay_date date NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  closed boolean NOT NULL DEFAULT false,
  PRIMARY KEY (rate_plan_id, room_type_id, stay_date),
  FOREIGN KEY (organization_id, property_id, rate_plan_id) REFERENCES rate_plans (organization_id, property_id, id),
  FOREIGN KEY (organization_id, property_id, room_type_id) REFERENCES room_types (organization_id, property_id, id)
);

CREATE TABLE reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  confirmation_number text NOT NULL,
  primary_guest_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN
    ('inquiry','tentative','confirmed','checked_in','checked_out','cancelled','no_show','waitlisted')),
  source text NOT NULL DEFAULT 'direct',
  special_requests text,
  version int NOT NULL DEFAULT 1,       -- optimistic lock for two people editing
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, property_id, id),
  UNIQUE (property_id, confirmation_number),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id),
  FOREIGN KEY (organization_id, primary_guest_id) REFERENCES guests (organization_id, id)
);
CREATE INDEX reservations_status_idx ON reservations (property_id, status);

CREATE TABLE reservation_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  reservation_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  room_id uuid,                         -- NULL until a physical room is assigned
  arrival date NOT NULL,
  departure date NOT NULL,
  adults int NOT NULL DEFAULT 1 CHECK (adults > 0),
  children int NOT NULL DEFAULT 0 CHECK (children >= 0),
  status text NOT NULL DEFAULT 'confirmed',   -- kept equal to reservations.status
  CHECK (departure > arrival),
  UNIQUE (organization_id, property_id, id),
  FOREIGN KEY (organization_id, property_id, reservation_id) REFERENCES reservations (organization_id, property_id, id),
  FOREIGN KEY (organization_id, property_id, room_type_id) REFERENCES room_types (organization_id, property_id, id),
  FOREIGN KEY (organization_id, property_id, room_type_id, room_id)
    REFERENCES rooms (organization_id, property_id, room_type_id, id),
  -- A physical room cannot be held by two stays on the same night.
  CONSTRAINT room_not_double_booked EXCLUDE USING gist
    (room_id WITH =, daterange(arrival, departure, '[)') WITH &&)
    WHERE (room_id IS NOT NULL AND status IN ('tentative','confirmed','checked_in'))
);
CREATE INDEX reservation_rooms_dates_idx ON reservation_rooms (property_id, arrival, departure);

CREATE TABLE reservation_guests (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  reservation_id uuid NOT NULL,
  guest_id uuid NOT NULL,
  PRIMARY KEY (reservation_id, guest_id),
  FOREIGN KEY (organization_id, property_id, reservation_id) REFERENCES reservations (organization_id, property_id, id),
  FOREIGN KEY (organization_id, guest_id) REFERENCES guests (organization_id, id)
);

-- The price agreed for each night, so later rate changes never rewrite a booking.
CREATE TABLE reservation_nights (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  reservation_room_id uuid NOT NULL,
  stay_date date NOT NULL,
  rate_plan_id uuid,
  rate_cents bigint NOT NULL CHECK (rate_cents >= 0),
  PRIMARY KEY (reservation_room_id, stay_date),
  FOREIGN KEY (organization_id, property_id, reservation_room_id) REFERENCES reservation_rooms (organization_id, property_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, property_id, rate_plan_id) REFERENCES rate_plans (organization_id, property_id, id)
);

CREATE TABLE reservation_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  reservation_id uuid NOT NULL,
  author_id uuid REFERENCES users(id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, property_id, reservation_id) REFERENCES reservations (organization_id, property_id, id)
);

CREATE TABLE reservation_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  reservation_id uuid NOT NULL,
  from_status text,
  to_status text NOT NULL,
  changed_by uuid REFERENCES users(id),
  changed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, property_id, reservation_id) REFERENCES reservations (organization_id, property_id, id)
);

CREATE TABLE availability_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  room_id uuid NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,                -- exclusive
  reason text NOT NULL,
  released_at timestamptz,
  CHECK (ends_on > starts_on),
  FOREIGN KEY (organization_id, property_id, room_id) REFERENCES rooms (organization_id, property_id, id),
  CONSTRAINT block_no_overlap EXCLUDE USING gist
    (room_id WITH =, daterange(starts_on, ends_on, '[)') WITH &&) WHERE (released_at IS NULL)
);

-- Inventory bookkeeping -------------------------------------------------------

CREATE FUNCTION adjust_inventory(p_type uuid, p_from date, p_to date, p_sold int, p_blocked int)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO room_type_inventory (organization_id, property_id, room_type_id, stay_date, total)
  SELECT t.organization_id, t.property_id, t.id, d::date,
         (SELECT count(*) FROM rooms r WHERE r.room_type_id = t.id AND r.archived_at IS NULL)
  FROM room_types t, generate_series(p_from, p_to - 1, interval '1 day') d
  WHERE t.id = p_type
  ON CONFLICT (room_type_id, stay_date) DO NOTHING;

  -- Lock nights in date order so concurrent bookings cannot deadlock.
  PERFORM 1 FROM room_type_inventory
   WHERE room_type_id = p_type AND stay_date >= p_from AND stay_date < p_to
   ORDER BY stay_date FOR UPDATE;

  UPDATE room_type_inventory SET sold = sold + p_sold, blocked = blocked + p_blocked
   WHERE room_type_id = p_type AND stay_date >= p_from AND stay_date < p_to;
END $$;

CREATE FUNCTION holds_inventory(p_status text) RETURNS boolean LANGUAGE sql IMMUTABLE AS
$$ SELECT p_status IN ('tentative','confirmed','checked_in') $$;

CREATE FUNCTION reservation_rooms_inventory() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND holds_inventory(OLD.status) THEN
    PERFORM adjust_inventory(OLD.room_type_id, OLD.arrival, OLD.departure, -1, 0);
  END IF;
  IF TG_OP <> 'DELETE' AND holds_inventory(NEW.status) THEN
    IF NEW.room_id IS NOT NULL AND EXISTS (
         SELECT 1 FROM availability_blocks b WHERE b.room_id = NEW.room_id AND b.released_at IS NULL
           AND daterange(b.starts_on, b.ends_on) && daterange(NEW.arrival, NEW.departure)) THEN
      RAISE EXCEPTION 'room is blocked for these dates' USING ERRCODE = 'exclusion_violation';
    END IF;
    PERFORM adjust_inventory(NEW.room_type_id, NEW.arrival, NEW.departure, 1, 0);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER reservation_rooms_inventory AFTER INSERT OR UPDATE OR DELETE ON reservation_rooms
  FOR EACH ROW EXECUTE FUNCTION reservation_rooms_inventory();

CREATE FUNCTION availability_blocks_inventory() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_type uuid;
BEGIN
  SELECT room_type_id INTO v_type FROM rooms WHERE id = NEW.room_id;
  IF TG_OP = 'INSERT' AND NEW.released_at IS NULL THEN
    IF EXISTS (SELECT 1 FROM reservation_rooms rr WHERE rr.room_id = NEW.room_id AND holds_inventory(rr.status)
                 AND daterange(rr.arrival, rr.departure) && daterange(NEW.starts_on, NEW.ends_on)) THEN
      RAISE EXCEPTION 'move the assigned reservation before blocking this room' USING ERRCODE = 'exclusion_violation';
    END IF;
    PERFORM adjust_inventory(v_type, NEW.starts_on, NEW.ends_on, 0, 1);
  ELSIF TG_OP = 'UPDATE' AND OLD.released_at IS NULL AND NEW.released_at IS NOT NULL THEN
    PERFORM adjust_inventory(v_type, OLD.starts_on, OLD.ends_on, 0, -1);
  ELSIF TG_OP = 'UPDATE' AND (NEW.room_id, NEW.starts_on, NEW.ends_on, NEW.released_at)
        IS DISTINCT FROM (OLD.room_id, OLD.starts_on, OLD.ends_on, OLD.released_at) THEN
    RAISE EXCEPTION 'release this block and create a new one' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER availability_blocks_inventory AFTER INSERT OR UPDATE ON availability_blocks
  FOR EACH ROW EXECUTE FUNCTION availability_blocks_inventory();

-- Status workflow --------------------------------------------------------------

CREATE FUNCTION check_reservation_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> OLD.status AND NOT (OLD.status, NEW.status) IN (
    ('inquiry','tentative'), ('inquiry','confirmed'), ('inquiry','waitlisted'), ('inquiry','cancelled'),
    ('waitlisted','tentative'), ('waitlisted','confirmed'), ('waitlisted','cancelled'),
    ('tentative','confirmed'), ('tentative','cancelled'),
    ('confirmed','checked_in'), ('confirmed','cancelled'), ('confirmed','no_show'),
    ('checked_in','checked_out'),
    ('cancelled','confirmed'), ('no_show','confirmed')
  ) THEN
    RAISE EXCEPTION 'reservation cannot go from % to %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reservations_transition BEFORE UPDATE OF status ON reservations
  FOR EACH ROW EXECUTE FUNCTION check_reservation_transition();

CREATE FUNCTION sync_reservation_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = OLD.status THEN RETURN NULL; END IF;
  INSERT INTO reservation_status_history (organization_id, property_id, reservation_id, from_status, to_status, changed_by)
  VALUES (NEW.organization_id, NEW.property_id, NEW.id,
          CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status,
          nullif(current_setting('app.user_id', true), '')::uuid);
  UPDATE reservation_rooms SET status = NEW.status WHERE reservation_id = NEW.id;
  RETURN NULL;
END $$;
CREATE TRIGGER reservations_sync AFTER INSERT OR UPDATE OF status ON reservations
  FOR EACH ROW EXECUTE FUNCTION sync_reservation_status();

CREATE FUNCTION inherit_reservation_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT status INTO NEW.status FROM reservations WHERE id = NEW.reservation_id;
  RETURN NEW;
END $$;
CREATE TRIGGER reservation_rooms_status BEFORE INSERT ON reservation_rooms
  FOR EACH ROW EXECUTE FUNCTION inherit_reservation_status();
