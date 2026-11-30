# LL Exam Portal — cPanel Installation & Deployment Guide

## 1. Server Requirements
- **PHP**: 8.2 or higher
- **Required PHP Extensions**: `pdo_mysql`, `curl`, `openssl`, `fileinfo`, `gd`, `mbstring`, `json`
- **Database**: MySQL 8.0+ or MariaDB 10.5+ (InnoDB required for `SELECT ... FOR UPDATE` row locking)
- **SSL**: Active HTTPS certificate (AutoSSL / Let's Encrypt in cPanel)

## 2. Directory Placement on cPanel
Extract the ZIP archive so sensitive files sit **outside** `public_html`:
- `/home/<cpanel_user>/public_html/` -> Contents of `public_html/`
- `/home/<cpanel_user>/private/` -> Contents of `private/`
- `/home/<cpanel_user>/cron/` -> Contents of `cron/`

Ensure `private/logs/` and `private/uploads/` have `0750` permissions and include `.htaccess` (`Deny from all`).

## 3. MySQL Database & Schema Import
1. Open **cPanel -> MySQL Databases**.
2. Create a database (e.g., `cpaneluser_ll_exam_portal`) and a MySQL user with **ALL PRIVILEGES**.
3. Open **phpMyAdmin**, select the database, and import `database/schema.sql`.
4. Verify all 14 tables (`users`, `admins`, `wallets`, `wallet_transactions`, `applications`, `payment_orders`, `payment_webhooks`, `refunds`, `complaints`, `complaint_replies`, `notifications`, `settings`, `api_logs`, `audit_logs`) were created.

## 4. Configuration (`private/config.php`)
1. Copy `private/config.example.php` to `private/config.php`.
2. Generate a 32-byte AES-256-GCM key:
   ```bash
   php -r "echo bin2hex(random_bytes(32)) . PHP_EOL;"
   ```
3. Set `app.base_url`, `app.encryption_key_hex`, `db.*` credentials, `ll_api.api_key`, and `upi_gateway.user_token`.
4. Update `public_html/.htaccess` and verify HTTPS redirect is active.

## 5. Create Initial Admin Account
Run once via cPanel Terminal / SSH (never hardcode default admin passwords in source files):
```bash
php -r '
require "/home/<cpanel_user>/private/bootstrap.php";
$hash = password_hash("ChooseAStrongAdminPass!2026", PASSWORD_ARGON2ID);
db()->prepare("INSERT INTO admins (username, display_name, password_hash, role, status) VALUES (?, ?, ?, \"SUPER_ADMIN\", \"ACTIVE\")")
  ->execute(["superadmin", "Portal Administrator", $hash]);
echo "Admin created.\n";
'
```

## 6. Configure cPanel Cron Jobs
Open **cPanel -> Cron Jobs** and add:
- Every minute (`* * * * *`): `php -q /home/<cpanel_user>/cron/sync-orders.php >/dev/null 2>&1`
- Every 2 minutes: `php -q /home/<cpanel_user>/cron/reconcile-payments.php >/dev/null 2>&1`
- Every 5 minutes: `php -q /home/<cpanel_user>/cron/reconcile-refunds.php >/dev/null 2>&1`
- Hourly: `php -q /home/<cpanel_user>/cron/cleanup-sensitive-data.php >/dev/null 2>&1`

## 7. Pre-Launch Provider Verification Checklist
- [ ] Confirm `POST https://csc1.top/api/ll_submit.php` response field for `provider_order_id` with authorized test submission.
- [ ] Obtain written confirmation from `csc1.top` that `type=resend` performs the intended Password Reset operation before enabling `password_reset_enabled` in Admin Settings.
- [ ] Confirm `POST https://upi.esevaprint.us.cc/api/check-order-status` accepts `gateway_order_id` vs `merchant_order_id` with a ₹1–₹10 live test transaction.
- [ ] Verify `GET https://csc1.top/api/ll_screenshot.php` response format (raw PNG bytes vs JSON URL).
