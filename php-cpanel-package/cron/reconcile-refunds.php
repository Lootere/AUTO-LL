<?php
declare(strict_types=1);
/**
 * Cron: Reconcile eligible refunds for confirmed FAILED applications without duplicate credits.
 * Recommended cPanel schedule: */5 * * * * php -q /home/USER/cron/reconcile-refunds.php
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only.');
}

require_once dirname(__DIR__) . '/private/bootstrap.php';

$lockFile = fopen(PRIVATE_ROOT . '/logs/reconcile-refunds.lock', 'c');
if (!$lockFile || !flock($lockFile, LOCK_EX | LOCK_NB)) {
    exit(0);
}

try {
    $stmt = db()->query(
        'SELECT id FROM applications
         WHERE status = "FAILED" AND refund_status IN ("NONE", "ELIGIBLE")
         ORDER BY id ASC
         LIMIT 50'
    );
    foreach ($stmt->fetchAll() as $row) {
        try {
            RefundService::processAutomaticRefund((int)$row['id']);
        } catch (Throwable $e) {
            error_log('[reconcile-refunds] app #' . $row['id'] . ': ' . $e->getMessage());
        }
    }
} finally {
    flock($lockFile, LOCK_UN);
    fclose($lockFile);
}
