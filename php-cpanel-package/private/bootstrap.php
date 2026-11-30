<?php
declare(strict_types=1);

define('PRIVATE_ROOT', __DIR__);
define('APP_ROOT', dirname(__DIR__));

$configPath = PRIVATE_ROOT . '/config.php';
if (!file_exists($configPath)) {
    http_response_code(500);
    exit('Configuration missing. Copy private/config.example.php to private/config.php.');
}

$CONFIG = require $configPath;
date_default_timezone_set($CONFIG['app']['timezone'] ?? 'Asia/Kolkata');

require_once PRIVATE_ROOT . '/services/Database.php';
require_once PRIVATE_ROOT . '/services/Security.php';
require_once PRIVATE_ROOT . '/services/AuditService.php';
require_once PRIVATE_ROOT . '/services/NotificationService.php';
require_once PRIVATE_ROOT . '/services/WalletService.php';
require_once PRIVATE_ROOT . '/services/LlApiService.php';
require_once PRIVATE_ROOT . '/services/PaymentGatewayService.php';
require_once PRIVATE_ROOT . '/services/RefundService.php';

Security::startSecureSession($CONFIG);

function db(): PDO {
    global $CONFIG;
    return Database::getConnection($CONFIG['db']);
}

function app_setting(string $key, string $default = ''): string {
    $stmt = db()->prepare('SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1');
    $stmt->execute([$key]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ? (string)$row['setting_value'] : $default;
}

function json_response(array $data, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function e(?string $value): string {
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
