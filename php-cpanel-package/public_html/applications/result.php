<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$appId = (int)($_GET['id'] ?? 0);
$stmt = db()->prepare('SELECT * FROM applications WHERE id = ? AND user_id = ? LIMIT 1');
$stmt->execute([$appId, $customerId]);
$app = $stmt->fetch();

if (!$app) {
    json_response(['ok' => false, 'error' => 'Application not found.'], 404);
}

$syncOutcome = 'CACHED';
$syncError = null;
$liveFetched = false;

if (!empty($app['provider_order_id'])) {
    try {
        $syncRes = LlApiService::syncApplicationRow((int)$app['id']);
        $syncOutcome = $syncRes['outcome'] ?? 'OK';
        $syncError = $syncRes['error'] ?? null;
        $liveFetched = ($syncOutcome === 'OK');
        $stmt->execute([$appId, $customerId]);
        $app = $stmt->fetch() ?: $app;
    } catch (Throwable $e) {
        $syncOutcome = 'ERROR';
        $syncError = $e->getMessage();
    }
}

$decodedPayload = !empty($app['result_payload_json']) ? json_decode((string)$app['result_payload_json'], true) : null;
$resultFields = is_array($decodedPayload['fields'] ?? null) ? $decodedPayload['fields'] : [];

json_response([
    'ok' => true,
    'live_fetched' => $liveFetched,
    'outcome' => $syncOutcome,
    'error' => $syncError,
    'application' => [
        'id' => (int)$app['id'],
        'internal_order_id' => $app['internal_order_id'],
        'provider_order_id' => $app['provider_order_id'],
        'application_number' => $app['application_number'],
        'service_type' => $app['service_type'],
        'status' => $app['status'],
        'provider_raw_status' => $app['provider_raw_status'],
        'result_summary' => $app['result_summary'] ?? null,
        'failure_reason' => $app['failure_reason'] ?? null,
        'result_fields' => $resultFields,
        'result_payload_json' => $app['result_payload_json'] ?? null,
        'screenshot_url' => $app['status'] === 'SUCCESS' && !empty($app['provider_order_id'])
            ? '/applications/screenshot.php?id=' . (int)$app['id']
            : null,
    ],
]);
