<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$appId = (int)($_GET['id'] ?? 0);
$download = ($_GET['download'] ?? '') === '1';

$stmt = db()->prepare('SELECT * FROM applications WHERE id = ? AND user_id = ? AND status = "SUCCESS" LIMIT 1');
$stmt->execute([$appId, $customerId]);
$app = $stmt->fetch();

if (!$app || empty($app['provider_order_id'])) {
    http_response_code(404);
    exit('Screenshot not available.');
}

try {
    $res = LlApiService::fetchScreenshot($app['provider_order_id'], $download);
    header('Content-Type: ' . ($res['content_type'] ?: 'image/png'));
    if ($download) {
        header('Content-Disposition: attachment; filename="ll-screenshot-' . preg_replace('/[^A-Za-z0-9\-]/', '', $app['application_number']) . '.png"');
    }
    echo $res['body'];
} catch (Throwable $e) {
    http_response_code(502);
    exit('Unable to fetch screenshot: ' . e($e->getMessage()));
}
