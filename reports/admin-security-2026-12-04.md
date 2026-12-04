# Admin session security — 4 December 2026

The existing admin cookie contained a fixed public value. Knowing that value was sufficient to pass checks, without knowing the administrator password. This review does not establish whether unauthorized access occurred.

Replaced the fixed cookie with a versioned HMAC-SHA256 signed session, random nonce, fixed eight-hour lifetime, constant-time signature checks and explicit administrator role. Signing material is derived from the configured server secrets, with a domain separator. Password or secret rotation invalidates existing sessions. Missing configuration fails closed. Cookies are HttpOnly, SameSite=Lax and Secure in production.

All existing admin session checks, including CV downloads, now use the shared verifier. Removed the employer-offers Basic authentication fallback, which could grant access when ADMIN_PASSWORD was absent. Added the missing guard to CV usage statistics. Proxy also protects admin API endpoints, with explicit matchers covering dotted paths. The login endpoint and existing independently authenticated statistics automation remain deliberate exceptions. Browser statistics updates no longer accept secret credentials in URLs; automation POST with x-admin-secret remains supported.

Mutating session requests reject foreign Origin and cross-site Fetch Metadata. Login has a MongoDB atomic counter allowing 20 attempts per client per 15-minute bucket, with TTL cleanup, shared across instances. Client identity trusts forwarded headers only when deployed on Vercel; elsewhere one shared local bucket is used. Database failure returns 503 rather than disabling protection. Vercel documents overwriting X-Forwarded-For: https://vercel.com/docs/headers/request-headers

Validation: security tests cover invalid/forged/tampered/expired sessions, password rotation, missing configuration, cross-site writes, secure cookie issuance, login throttling and failures, all admin route handlers rejecting the legacy cookie before accessing data, CV denial and statistics credential handling. Existing employer publication recovery tests remain included. Production verification recorded separately after deployment.

Administrators must log in again after rollout. This targeted repair is not a comprehensive security audit or a finding of data compromise. Existing valid stolen signed sessions cannot be revoked individually; server secret/password rotation invalidates all sessions.
