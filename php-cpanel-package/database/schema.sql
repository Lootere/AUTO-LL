-- LL Exam Portal — Production MySQL / MariaDB Schema (PHP 8.2+ / cPanel)
-- Engine: InnoDB | Charset: utf8mb4

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS `ll_exam_portal` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `ll_exam_portal`;

-- 1. users
CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `full_name` VARCHAR(120) NOT NULL,
  `mobile` VARCHAR(15) NOT NULL,
  `email` VARCHAR(160) NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `status` ENUM('ACTIVE', 'BLOCKED') NOT NULL DEFAULT 'ACTIVE',
  `reset_token_hash` VARCHAR(64) NULL,
  `reset_token_expires_at` DATETIME NULL,
  `failed_login_attempts` INT UNSIGNED NOT NULL DEFAULT 0,
  `locked_until` DATETIME NULL,
  `last_login_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_users_mobile` (`mobile`),
  KEY `idx_users_status` (`status`),
  KEY `idx_users_reset_token` (`reset_token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. admins
CREATE TABLE IF NOT EXISTS `admins` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(64) NOT NULL,
  `display_name` VARCHAR(120) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('SUPER_ADMIN', 'OPERATOR') NOT NULL DEFAULT 'SUPER_ADMIN',
  `status` ENUM('ACTIVE', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
  `failed_login_attempts` INT UNSIGNED NOT NULL DEFAULT 0,
  `locked_until` DATETIME NULL,
  `last_login_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_admins_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. wallets
CREATE TABLE IF NOT EXISTS `wallets` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `balance` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `currency` CHAR(3) NOT NULL DEFAULT 'INR',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_wallets_user` (`user_id`),
  CONSTRAINT `fk_wallets_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. wallet_transactions (Immutable Ledger)
CREATE TABLE IF NOT EXISTS `wallet_transactions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `wallet_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `txn_ref` VARCHAR(64) NOT NULL,
  `idempotency_key` VARCHAR(96) NOT NULL,
  `txn_type` ENUM('DEPOSIT', 'SERVICE_DEBIT', 'AUTO_REFUND', 'ADMIN_CREDIT', 'ADMIN_DEBIT') NOT NULL,
  `direction` ENUM('CREDIT', 'DEBIT') NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `balance_before` DECIMAL(12,2) NOT NULL,
  `balance_after` DECIMAL(12,2) NOT NULL,
  `status` ENUM('COMPLETED', 'PENDING', 'REVERSED') NOT NULL DEFAULT 'COMPLETED',
  `reference_type` VARCHAR(40) NULL,
  `reference_id` VARCHAR(64) NULL,
  `description` VARCHAR(255) NOT NULL,
  `created_by_admin_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_wallet_txn_ref` (`txn_ref`),
  UNIQUE KEY `uniq_wallet_idempotency` (`idempotency_key`),
  KEY `idx_wallet_txns_user_created` (`user_id`, `created_at`),
  KEY `idx_wallet_txns_type` (`txn_type`),
  CONSTRAINT `fk_wallet_txns_wallet` FOREIGN KEY (`wallet_id`) REFERENCES `wallets` (`id`),
  CONSTRAINT `fk_wallet_txns_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. applications
CREATE TABLE IF NOT EXISTS `applications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `internal_order_id` VARCHAR(64) NOT NULL,
  `provider_order_id` VARCHAR(96) NULL,
  `service_type` ENUM('LL_EXAM', 'PASSWORD_RESET') NOT NULL,
  `provider_operation` VARCHAR(32) NOT NULL,
  `application_number` VARCHAR(64) NOT NULL,
  `dob_encrypted` TEXT NULL,
  `portal_password_encrypted` TEXT NULL,
  `photo_path` VARCHAR(255) NULL,
  `customer_price_snapshot` DECIMAL(10,2) NOT NULL,
  `provider_rate_snapshot` DECIMAL(10,2) NOT NULL,
  `status` ENUM('SUBMITTING', 'PENDING', 'PENDING_REVIEW', 'SUCCESS', 'FAILED') NOT NULL DEFAULT 'SUBMITTING',
  `provider_raw_status` VARCHAR(120) NULL,
  `failure_reason` TEXT NULL,
  `result_summary` VARCHAR(255) NULL,
  `result_payload_json` MEDIUMTEXT NULL,
  `refund_status` ENUM('NONE', 'ELIGIBLE', 'REFUNDED') NOT NULL DEFAULT 'NONE',
  `refund_txn_id` VARCHAR(64) NULL,
  `provider_refund_reconciled` TINYINT(1) NOT NULL DEFAULT 0,
  `screenshot_cached_path` VARCHAR(255) NULL,
  `sensitive_expires_at` DATETIME NULL,
  `sensitive_purged_at` DATETIME NULL,
  `last_synced_at` DATETIME NULL,
  `completed_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_app_internal_order` (`internal_order_id`),
  UNIQUE KEY `uniq_app_provider_order` (`provider_order_id`),
  KEY `idx_apps_user_status` (`user_id`, `status`),
  KEY `idx_apps_status_sync` (`status`, `last_synced_at`),
  KEY `idx_apps_sensitive_exp` (`sensitive_expires_at`, `sensitive_purged_at`),
  CONSTRAINT `fk_apps_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. payment_orders
CREATE TABLE IF NOT EXISTS `payment_orders` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `merchant_order_id` VARCHAR(64) NOT NULL,
  `gateway_order_id` VARCHAR(96) NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `payment_url` TEXT NULL,
  `status` ENUM('CREATED', 'PENDING', 'COMPLETED', 'FAILED', 'EXPIRED') NOT NULL DEFAULT 'CREATED',
  `gateway_txn_status` VARCHAR(64) NULL,
  `gateway_reference` VARCHAR(120) NULL,
  `wallet_credited` TINYINT(1) NOT NULL DEFAULT 0,
  `wallet_txn_id` BIGINT UNSIGNED NULL,
  `verified_at` DATETIME NULL,
  `last_checked_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_pay_merchant_order` (`merchant_order_id`),
  UNIQUE KEY `uniq_pay_gateway_order` (`gateway_order_id`),
  UNIQUE KEY `uniq_pay_gateway_ref` (`gateway_reference`),
  KEY `idx_pay_user_status` (`user_id`, `status`),
  CONSTRAINT `fk_pay_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. payment_webhooks
CREATE TABLE IF NOT EXISTS `payment_webhooks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `merchant_order_id` VARCHAR(64) NULL,
  `gateway_order_id` VARCHAR(96) NULL,
  `source_ip` VARCHAR(45) NULL,
  `headers_json` TEXT NULL,
  `payload_raw` LONGTEXT NOT NULL,
  `verification_status` ENUM('UNVERIFIED_RETURN', 'SERVER_VERIFIED', 'REJECTED') NOT NULL DEFAULT 'UNVERIFIED_RETURN',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_webhooks_orders` (`merchant_order_id`, `gateway_order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. refunds
CREATE TABLE IF NOT EXISTS `refunds` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `application_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `wallet_txn_id` BIGINT UNSIGNED NOT NULL,
  `refund_txn_ref` VARCHAR(64) NOT NULL,
  `amount` DECIMAL(10,2) NOT NULL,
  `reason` VARCHAR(255) NOT NULL,
  `provider_refund_status` ENUM('PENDING_CHECK', 'CONFIRMED_BY_PROVIDER', 'MISMATCH') NOT NULL DEFAULT 'PENDING_CHECK',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_refund_application` (`application_id`),
  UNIQUE KEY `uniq_refund_txn_ref` (`refund_txn_ref`),
  CONSTRAINT `fk_refund_app` FOREIGN KEY (`application_id`) REFERENCES `applications` (`id`),
  CONSTRAINT `fk_refund_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`),
  CONSTRAINT `fk_refund_wallet_txn` FOREIGN KEY (`wallet_txn_id`) REFERENCES `wallet_transactions` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. complaints
CREATE TABLE IF NOT EXISTS `complaints` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `complaint_code` VARCHAR(32) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `application_id` BIGINT UNSIGNED NULL,
  `category` ENUM('APPLICATION_DELAY', 'PAYMENT_ISSUE', 'REFUND_DISPUTE', 'SCREENSHOT_ISSUE', 'OTHER') NOT NULL,
  `subject` VARCHAR(180) NOT NULL,
  `description` TEXT NOT NULL,
  `attachment_path` VARCHAR(255) NULL,
  `status` ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED', 'REJECTED') NOT NULL DEFAULT 'OPEN',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_complaint_code` (`complaint_code`),
  KEY `idx_complaints_user_status` (`user_id`, `status`),
  CONSTRAINT `fk_complaints_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`),
  CONSTRAINT `fk_complaints_app` FOREIGN KEY (`application_id`) REFERENCES `applications` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. complaint_replies
CREATE TABLE IF NOT EXISTS `complaint_replies` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `complaint_id` BIGINT UNSIGNED NOT NULL,
  `sender_type` ENUM('CUSTOMER', 'ADMIN') NOT NULL,
  `sender_id` BIGINT UNSIGNED NOT NULL,
  `message` TEXT NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_reply_complaint` (`complaint_id`),
  CONSTRAINT `fk_reply_complaint` FOREIGN KEY (`complaint_id`) REFERENCES `complaints` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. notifications
CREATE TABLE IF NOT EXISTS `notifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `type` ENUM('APP_SUBMITTED', 'APP_PENDING', 'APP_SUCCESS', 'APP_FAILED', 'WALLET_CREDITED', 'WALLET_DEBITED', 'REFUND_COMPLETED', 'COMPLAINT_REPLY', 'ADMIN_BROADCAST') NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `message` TEXT NOT NULL,
  `reference_id` VARCHAR(64) NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_notif_user_read` (`user_id`, `is_read`, `created_at`),
  CONSTRAINT `fk_notif_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. settings
CREATE TABLE IF NOT EXISTS `settings` (
  `setting_key` VARCHAR(80) NOT NULL,
  `setting_value` TEXT NOT NULL,
  `is_secret` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. api_logs
CREATE TABLE IF NOT EXISTS `api_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `provider` ENUM('CSC_LL_API', 'UPI_GATEWAY') NOT NULL,
  `endpoint` VARCHAR(180) NOT NULL,
  `method` VARCHAR(10) NOT NULL,
  `reference_id` VARCHAR(64) NULL,
  `http_status` INT NULL,
  `request_redacted` TEXT NULL,
  `response_redacted` MEDIUMTEXT NULL,
  `duration_ms` INT UNSIGNED NULL,
  `error_message` VARCHAR(255) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_api_logs_ref` (`reference_id`),
  KEY `idx_api_logs_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. audit_logs
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_type` ENUM('ADMIN', 'SYSTEM', 'CUSTOMER') NOT NULL,
  `actor_id` BIGINT UNSIGNED NULL,
  `action` VARCHAR(100) NOT NULL,
  `target_type` VARCHAR(60) NULL,
  `target_id` VARCHAR(64) NULL,
  `reason` VARCHAR(255) NULL,
  `metadata_json` TEXT NULL,
  `ip_address` VARCHAR(45) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_actor` (`actor_type`, `actor_id`),
  KEY `idx_audit_action_created` (`action`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Default Business Configuration
INSERT INTO `settings` (`setting_key`, `setting_value`, `is_secret`) VALUES
('site_name', 'LL Exam Portal', 0),
('ll_exam_price', '100.00', 0),
('ll_exam_provider_rate', '80.00', 0),
('ll_exam_enabled', '1', 0),
('password_reset_price', '10.00', 0),
('password_reset_provider_rate', '5.00', 0),
('password_reset_enabled', '1', 0),
('password_reset_verified_with_provider', '1', 0),
('whatsapp_support_url', 'https://wa.me/9454956489', 0),
('whatsapp_support_number', '9454956489', 0),
('whatsapp_group_url', 'https://chat.whatsapp.com/DnxukM62o1l3hGD4sCSvxL', 0),
('print_portal_url', 'https://shivaprint.xyz', 0),
('max_photo_size_kb', '512', 0),
('sensitive_retention_hours', '24', 0),
('ll_api_base_url', 'https://csc1.top/api', 0),
('ll_api_key', '', 1),
('upi_gateway_base_url', 'https://upi.esevaprint.us.cc/api', 0),
('upi_gateway_user_token', '', 1)
ON DUPLICATE KEY UPDATE `setting_key` = `setting_key`;

SET FOREIGN_KEY_CHECKS = 1;
