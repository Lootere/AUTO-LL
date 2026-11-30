<?php
declare(strict_types=1);
/**
 * Cron: Reconcile pending UPI.eSevaPrint.us.cc payment orders server-to-server.
 * Recommended cPanel schedule: */2 * * * * php -q /home/USER/cron/reconcile-payments.php
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only.');
}

require_once dirname(__DIR__) . '/private/bootstrap.php';

$lockFile = fopen(PRIVATE_ROOT . '/logs/reconcile-payments.lock', 'c');
if (!$lockFile || !flock($lockFile, LOCK_EX | LOCK_NB)) {
    exit(0);
}

try {
    $stmt = db()->query(
        'SELECT merchant_order_id FROM payment_orders
         WHERE status IN ("CREATED", "PENDING") AND wallet_credited = 0
           AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
         ORDER BY id ASC
         LIMIT 40'
    );
    foreach ($stmt->fetchAll() as $row) {
        try {
            PaymentGatewayService::verifyAndCreditOrder($row['merchant_order_id']);
        } catch (Throwable $e) {
            error_log('[reconcile-payments] ' . $row['merchant_order_id'] . ': ' . $e->getMessage());
        }
    }
} finally {
    flock($lockFile, LOCK_UN);
    fclose($lockFile);
}
