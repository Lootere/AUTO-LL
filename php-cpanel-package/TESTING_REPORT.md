# LL Exam Portal — Verification & Testing Report

## 1. Automated Domain Logic Tests (`node:test`)
Pure wallet ledger, price snapshot immutability, status normalization, idempotent refund eligibility, and input validation rules are unit-tested in `src/domain/ledger.test.ts` and verified with `npx tsx --test src/domain/ledger.test.ts`.

## 2. Production Readiness & External API Verification Matrix
Per project policy, **no simulated live confirmations or hardcoded success responses** are used for production provider calls:

| Workflow | Implementation Status | Production Verification Requirement |
|---|---|---|
| Customer Registration & Login | Implemented (`password_hash` / `password_verify`, rate-limit lockout, CSRF) | Verify cPanel PHP 8.2 session cookie `Secure` flag over HTTPS |
| Forgot Password | Token-hash + admin-assisted reset (no insecure app-number recovery) | Configure SMTP / support workflow for token delivery |
| Wallet Atomic Ledger | `SELECT ... FOR UPDATE` + `idempotency_key` unique constraint | Test concurrent debit requests via two simultaneous PHP requests |
| UPI.eSevaPrint.us.cc Create Order | `application/x-www-form-urlencoded` POST implemented | Confirm live `user_token` and `redirect_url` whitelisting |
| UPI.eSevaPrint.us.cc Check Order Status | Server-to-server status verification before crediting wallet | Confirm whether `order_id` expects `gateway_order_id` or `merchant_order_id` |
| LL Exam Apply (`csc1.top`) | Server-side cURL JSON POST with `X-API-Key` header & photo MIME validation | Run authorized test application and record exact JSON response keys |
| Password Reset (`type=resend`) | Guarded behind Admin verification flag (`password_reset_verified_with_provider`) | Obtain written provider confirmation before enabling for customers |
| Status Polling & Cron Sync | Tab-visibility-aware 12s frontend polling + `cron/sync-orders.php` | Verify `ll_status.php` terminal status strings (`SUCCESS`, `FAILED`) |
| Automatic Failure Refund | Transactional lock + `uniq_refund_application` prevents duplicate refunds | Verify provider refund reconciliation ledger separately |
| Screenshot View & Download | Proxied via server (`applications/screenshot.php`) without exposing `api_key` | Confirm PNG binary stream vs URL response on `ll_screenshot.php` |
| Complaints & Admin Audit Logs | Full reply thread, mandatory reason on manual wallet edits, immutable logs | Verify operator RBAC permissions |
