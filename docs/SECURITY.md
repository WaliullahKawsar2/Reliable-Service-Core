# Security model

## Identity and sessions

The service accepts bearer access JWTs in the Authorization header. It neither sets nor authenticates with cookies. A copied cookie alone cannot sign in. A copied valid bearer token can impersonate its owner until expiry or revocation, as described in [RFC 6750](https://www.rfc-editor.org/rfc/rfc6750). Use HTTPS outside local development. Keep browser tokens in memory, avoid shared terminals, and never post credentials in tickets.

- Argon2id hashes passwords. Registration accepts only email and password. Database defaults assign the customer role. A separate seed refuses to promote an existing customer.
- HS256 access tokens last 15 minutes. Verification checks the allowed algorithm, issuer, audience, subject, session ID, expiry and live session. Database role and ownership checks protect individual operations.
- Refresh tokens are random 32-byte secrets. PostgreSQL retains digests. A session expires seven days after login. Each refresh consumes its token while holding a database lock. Reuse revokes the session, following the rotation model in [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700#section-4.14).
- Serialize client refresh calls. If the refresh response is lost, signing in again is safer than reusing a consumed token. Logout invalidates the current session before returning. It does not undo a request that already passed authorization.
- If theft is suspected, revoke the affected session. An operator can revoke all sessions for a known affected account by setting its sessions’ revoked_at timestamps. Rotate compromised signing secrets and review access. Removing a browser token alone cannot revoke a copied credential.

## Request controls

The API limits requests by peer IP in memory. Default routes allow 120 per minute, login and registration each allow 10 per minute, and refresh allows 30 per minute. The API ignores untrusted forwarding headers. Requests through a proxy may share a limit. Confirm proxy topology and configure a trusted edge and shared rate-limit store before scaling horizontally. Limits reset on process restart.

The server restricts body size, rejects unknown JSON fields, bounds arrays and quantities, and denies writes from unrelated browser origins. Origin checks help browsers but cannot prove that a request came from a legitimate human. Automated clients can omit Origin. A valid identity still needs authorization. Only admins can advance status or inspect audit trails. Customers cannot assign ownership.

Database values use parameterized queries. Response schemas restrict exposed fields. Application request logs omit headers, bodies, credentials and raw query strings. Check reverse proxy logs independently. Errors expose request IDs for correlation. Request limits, authorization and validation address different risks. See [OWASP REST security guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html).

## Boundaries

Use synthetic data. There is no email verification, MFA, bot challenge, distributed denial-of-service protection, device binding or automated session cleanup. Registration conflicts can disclose that an email is registered. A production deployment would need a retention policy, separate migration and runtime database permissions, external abuse monitoring and an account recovery process. Automated tests cover specific cases and do not certify the absence of vulnerabilities.
