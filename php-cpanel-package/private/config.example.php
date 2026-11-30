<?php
/**
 * Private configuration template for LL Exam Portal.
 * Copy this file to private/config.php outside public_html and fill production values.
 * Never commit private/config.php to version control.
 */

return [
    'app' => [
        'name' => 'LL Exam Portal',
        'base_url' => 'https://your-domain.example',
        'env' => 'production',
        'timezone' => 'Asia/Kolkata',
        // Generate with: php -r "echo bin2hex(random_bytes(32));"
        'encryption_key_hex' => 'REPLACE_WITH_64_HEX_CHARACTERS_32_BYTES_KEY',
        'session_lifetime_seconds' => 7200,
    ],
    'db' => [
        'host' => 'localhost',
        'port' => 3306,
        'database' => 'cpaneluser_ll_exam_portal',
        'username' => 'cpaneluser_dbuser',
        'password' => 'REPLACE_WITH_STRONG_DB_PASSWORD',
        'charset' => 'utf8mb4',
    ],
    'll_api' => [
        'base_url' => 'https://csc1.top/api',
        'api_key' => 'REPLACE_WITH_CSC1_API_KEY',
        'timeout_seconds' => 25,
    ],
    'upi_gateway' => [
        'base_url' => 'https://upi.esevaprint.us.cc/api',
        'user_token' => 'REPLACE_WITH_UPI_USER_TOKEN',
        'timeout_seconds' => 20,
    ],
    'security' => [
        'max_login_attempts' => 5,
        'lockout_minutes' => 15,
        'max_photo_bytes' => 524288,
        'sensitive_retention_hours' => 24,
    ],
];
