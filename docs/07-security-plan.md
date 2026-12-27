# Security plan

Nothing here is a compliance claim. Controls need independent review before real guest data is used.

| Area | Plan |
| --- | --- |
| Passwords | argon2id; breached-password check; reset by single-use expiring link |
| Sessions | Random token, hash stored, idle and absolute expiry, revocable |
| MFA | TOTP required for owners, managers and finance before any pilot |
| Login abuse | Rate limit and temporary lockout |
| Authorization | Permission and property check on the server for every action |
| Tenant isolation | Row-level security and composite keys, tested |
| Global tables | `users`, `user_sessions` and `webhook_events` have no tenant column; only auth and webhook code may query them. Splitting a separate database role for this is on the backlog |
| Injection and XSS | Parameterized queries, output encoding, content security policy |
| CSRF | SameSite cookies and origin checks |
| Payments | Processor-hosted fields and tokens only; no card numbers or CVV stored |
| Uploads | Type and size checks, private storage (later) |
| Secrets | Environment variables, never committed; integration credentials encrypted |
| Logging | Append-only audit log for sensitive actions; no personal data in error logs |
| Backups | Encrypted daily backups and a restore drill |
| Dependencies | Automated update alerts |
| Privacy | Collect the minimum; export and anonymize on request; review state law before launch |
| Incidents | Written response and notification steps before a pilot |
