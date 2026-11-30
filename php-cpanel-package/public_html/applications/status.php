<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$stmt = db()->prepare(
    'SELECT * FROM applications
     WHERE user_id = ? AND status IN ("SUBMITTING", "PENDING", "PENDING_REVIEW") AND provider_order_id IS NOT NULL
     ORDER BY id DESC LIMIT 20'
);
$stmt->execute([$customerId]);
$updated = [];

foreach ($stmt->fetchAll() as $app) {
    try {
        $updated[] = LlApiService::syncApplicationRow((int)$app['id']);
    } catch (Throwable $e) {
        $updated[] = ['id' => (int)$app['id'], 'status' => $app['status'], 'outcome' => 'ERROR', 'error' => $e->getMessage()];
    }
}

json_response(['ok' => true, 'updated' => $updated]);
