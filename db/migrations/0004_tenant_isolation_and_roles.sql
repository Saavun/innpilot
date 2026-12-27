-- InnPilot 0004: row-level security and the initial role catalogue.
-- The application connects as innpilot_app (not the table owner) and sets
-- app.organization_id inside every transaction. No setting means no rows.

CREATE ROLE innpilot_app NOLOGIN;
GRANT USAGE ON SCHEMA public TO innpilot_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO innpilot_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO innpilot_app;
REVOKE UPDATE, DELETE ON folio_entries, audit_logs, reservation_status_history FROM innpilot_app;
REVOKE INSERT, UPDATE, DELETE ON roles, permissions, role_permissions FROM innpilot_app;

CREATE FUNCTION current_org() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.organization_id', true), '')::uuid $$;

DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns
            WHERE table_schema = 'public' AND column_name = 'organization_id' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (organization_id = current_org()) WITH CHECK (organization_id = current_org())', t);
  END LOOP;
END $$;
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON organizations USING (id = current_org()) WITH CHECK (id = current_org());
-- users, user_sessions and webhook_events are global; only the auth and webhook
-- services read them (see docs/07-security-plan.md).

INSERT INTO roles (key, name) VALUES
 ('org_owner','Organization Owner'), ('property_owner','Property Owner'), ('general_manager','General Manager'),
 ('assistant_manager','Assistant Manager'), ('front_desk_manager','Front Desk Manager'), ('front_desk','Front Desk Employee'),
 ('housekeeping_supervisor','Housekeeping Supervisor'), ('housekeeper','Housekeeping Employee'),
 ('maintenance','Maintenance Employee'), ('finance','Accountant or Finance User'), ('auditor','Read-Only Auditor');

INSERT INTO permissions (key, description) VALUES
 ('property.configure','Change property, room and tax settings'),
 ('users.manage','Invite people and change roles'),
 ('reservations.read','View reservations and guests'),
 ('reservations.write','Create and change reservations'),
 ('rates.override','Change a quoted rate'),
 ('frontdesk.operate','Check guests in and out'),
 ('payments.collect','Record payments'),
 ('payments.refund','Issue refunds'),
 ('folio.adjust','Post adjustments'),
 ('nightaudit.run','Close the business date'),
 ('housekeeping.work','Update assigned rooms'),
 ('housekeeping.manage','Assign and inspect rooms'),
 ('maintenance.work','Work maintenance requests'),
 ('reports.operational','View operational reports'),
 ('reports.financial','View financial reports');

INSERT INTO role_permissions (role_key, permission_key)
SELECT r.key, p.key FROM roles r, permissions p WHERE r.key IN ('org_owner','property_owner');
INSERT INTO role_permissions (role_key, permission_key)
SELECT 'general_manager', key FROM permissions;
INSERT INTO role_permissions (role_key, permission_key)
SELECT v.r, unnest(v.p) FROM (VALUES
 ('assistant_manager', ARRAY['reservations.read','reservations.write','rates.override','frontdesk.operate','payments.collect','payments.refund','nightaudit.run','housekeeping.manage','maintenance.work','reports.operational']),
 ('front_desk_manager', ARRAY['reservations.read','reservations.write','rates.override','frontdesk.operate','payments.collect','folio.adjust','nightaudit.run','reports.operational']),
 ('front_desk', ARRAY['reservations.read','reservations.write','frontdesk.operate','payments.collect']),
 ('housekeeping_supervisor', ARRAY['housekeeping.work','housekeeping.manage']),
 ('housekeeper', ARRAY['housekeeping.work']),
 ('maintenance', ARRAY['maintenance.work']),
 ('finance', ARRAY['reservations.read','payments.refund','folio.adjust','reports.operational','reports.financial']),
 ('auditor', ARRAY['reservations.read','reports.operational','reports.financial'])
) AS v(r, p);
