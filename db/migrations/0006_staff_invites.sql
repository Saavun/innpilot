-- InnPilot 0006: staff invites. Only a hash of each link's token is stored.
CREATE TABLE staff_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  email text NOT NULL,
  role_key text NOT NULL REFERENCES roles(key),
  token_hash bytea NOT NULL UNIQUE,
  invited_by uuid NOT NULL REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, property_id) REFERENCES properties (organization_id, id)
);
CREATE UNIQUE INDEX staff_invites_open ON staff_invites (organization_id, lower(email))
  WHERE accepted_at IS NULL AND revoked_at IS NULL;

GRANT SELECT, INSERT, UPDATE ON staff_invites TO innpilot_app;
ALTER TABLE staff_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON staff_invites USING (organization_id = current_org()) WITH CHECK (organization_id = current_org());
