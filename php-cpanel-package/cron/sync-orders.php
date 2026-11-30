<?php
declare(strict_types=1);
/**
 * Cron: Synchronize pending application statuses from csc1.top API.
 * Recommended cPanel schedule: * * * * * php -q /home/USER/cron/sync-orders.php
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only.');
}

require_once dirname(__DIR__) . '/private/bootstrap.php';

$lockFile = fopen(PRIVATE_ROOT . '/logs/sync-orders.lock', 'c');
if (!$lockFile || !flock($lockFile, LOCK_EX | LOCK_NB)) {
    exit(0);
}

try {
    $stmt = db()->query(
        'SELECT id, internal_order_id FROM applications
         WHERE status IN ("SUBMITTING", "PENDING", "PENDING_REVIEW")
           AND provider_order_id IS NOT NULL
         ORDER BY COALESCE(last_synced_at, created_at) ASC
         LIMIT 50'
    );
    $apps = $stmt->fetchAll();

    foreach ($apps as $app) {
        try {
            LlApiService::syncApplicationRow((int)$app['id']);
        } catch (Throwable $e) {
            error_log('[sync-orders] ' . $app['internal_order_id'] . ': ' . $e->getMessage());
            db()->prepare('UPDATE applications SET last_synced_at = NOW() WHERE id = ?')->execute([$app['id']]);
        }
    }
} finally {
    flock($lockFile, LOCK_UN);
    fclose($lockFile);
}
