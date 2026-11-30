<?php
declare(strict_types=1);

final class LlApiService {
    public static function getConfig(): array {
        global $CONFIG;
        $dbUrl = app_setting('ll_api_base_url', $CONFIG['ll_api']['base_url'] ?? 'https://csc1.top/api');
        $cleanUrl = (string)preg_replace('/\/+(ll_submit|ll_status|ll_screenshot|balance)\.php(\?.*)?$/i', '', trim($dbUrl));
        $cleanUrl = rtrim($cleanUrl, '/');
        if ($cleanUrl === '') {
            $cleanUrl = 'https://csc1.top/api';
        }
        $dbKey = trim(app_setting('ll_api_key', ''));
        $cfgKey = trim((string)($CONFIG['ll_api']['api_key'] ?? ''));
        $apiKey = $dbKey !== '' ? $dbKey : $cfgKey;
        if (preg_match('/^(YOUR_API_KEY|MY_LL_API_KEY|REPLACE_)/i', $apiKey)) {
            $apiKey = '';
        }
        return [
            'base_url' => $cleanUrl,
            'api_key' => $apiKey,
            'timeout' => (int)($CONFIG['ll_api']['timeout_seconds'] ?? 25),
        ];
    }

    public static function parseStatusToken(string $raw): ?string {
        $s = strtoupper(trim($raw));
        if ($s === '' || $s === 'OK' || $s === 'TRUE' || $s === 'FALSE') {
            return null;
        }
        if (in_array($s, ['SUCCESS', 'COMPLETED', 'APPROVED', 'DONE', 'PASSED', 'PASS', 'FINISHED', 'EXAM_COMPLETED', 'EXAM_PASSED', 'EXAM_DONE', 'RESULT_DECLARED'], true)) {
            return 'SUCCESS';
        }
        if (in_array($s, ['FAILED', 'FAILURE', 'FAIL', 'REJECTED', 'REJECT', 'CANCELLED', 'CANCELED', 'DECLINED', 'ABORTED', 'EXPIRED', 'AUTO_REFUNDED', 'AUTO-REFUNDED', 'AUTO REFUNDED', 'REFUNDED', 'ORDER_FAILED', 'ORDER_REJECTED', 'EXAM_FAILED'], true)) {
            return 'FAILED';
        }
        if (in_array($s, ['REVIEW', 'UNDER_REVIEW', 'PENDING_REVIEW', 'MANUAL_REVIEW'], true)) {
            return 'PENDING_REVIEW';
        }
        if ($s === 'SUBMITTING') {
            return 'SUBMITTING';
        }
        if (in_array($s, ['PENDING', 'PROCESSING', 'IN_PROGRESS', 'IN PROGRESS', 'QUEUED', 'WAITING', 'SUBMITTED', 'UNDER_PROCESS', 'OPEN', 'INITIATED', 'RUNNING'], true)) {
            return 'PENDING';
        }

        if (preg_match('/\b(REJECTED|REJECT|FAILED|FAILURE|DECLINED|CANCELLED|CANCELED|AUTO[-_ ]?REFUNDED|REFUNDED)\b/', $s)) {
            return 'FAILED';
        }
        if (preg_match('/\b(COMPLETED|APPROVED|PASSED|PASS|FINISHED|EXAM_COMPLETED|EXAM_DONE|RESULT_DECLARED)\b/', $s)) {
            return 'SUCCESS';
        }
        if (preg_match('/\b(UNDER_REVIEW|MANUAL_REVIEW|PENDING_REVIEW)\b/', $s)) {
            return 'PENDING_REVIEW';
        }
        if (preg_match('/\b(PENDING|PROCESSING|IN_PROGRESS|QUEUED|WAITING|SUBMITTED)\b/', $s)) {
            return 'PENDING';
        }
        return null;
    }

    public static function normalizeStatus(string $raw): string {
        return self::parseStatusToken($raw) ?? 'PENDING';
    }

    public static function extractProviderOrderId(array $decoded): string {
        $nested = null;
        foreach (['data', 'order', 'result', 'response'] as $k) {
            if (isset($decoded[$k]) && is_array($decoded[$k])) {
                $nested = $decoded[$k];
                break;
            }
        }
        $candidates = [
            $decoded['order_id'] ?? null,
            $decoded['orderId'] ?? null,
            $decoded['order_no'] ?? null,
            $nested['order_id'] ?? null,
            $nested['orderId'] ?? null,
            $nested['order_no'] ?? null,
            is_scalar($decoded['order'] ?? null) ? $decoded['order'] : null,
            $nested['id'] ?? null,
            $decoded['id'] ?? null,
        ];
        foreach ($candidates as $cand) {
            if (is_scalar($cand) && trim((string)$cand) !== '') {
                return trim((string)$cand);
            }
        }
        return '';
    }

    private static function pickFirstNonEmptyString(?array $arr, array $keys): string {
        if (!$arr) return '';
        foreach ($keys as $k) {
            if (isset($arr[$k]) && is_scalar($arr[$k])) {
                $val = trim((string)$arr[$k]);
                if ($val !== '') return $val;
            }
        }
        return '';
    }

    public static function extractNonSensitiveResultFields(array $decoded): array {
        $out = [];
        $visit = function (array $arr, string $prefix, int $depth) use (&$out, &$visit): void {
            foreach ($arr as $k => $v) {
                $keyStr = (string)$k;
                if (preg_match('/^(api_?key|user_?token|token|password|portal_?password|custom_?photo|photo|dob|secret)$/i', $keyStr)) {
                    continue;
                }
                $label = $prefix !== '' ? "$prefix.$keyStr" : $keyStr;
                if (is_scalar($v)) {
                    $str = trim((string)$v);
                    if ($str !== '') {
                        $str = (string)preg_replace('/(api_key|user_token|password|token)=[^&\s"\']+/i', '$1=[REDACTED]', $str);
                        $out[$label] = substr($str, 0, 400);
                    }
                } elseif ($depth < 2 && is_array($v) && !array_is_list($v)) {
                    $nextPrefix = ($prefix === '' && in_array($keyStr, ['data', 'order', 'result', 'response'], true)) ? '' : $label;
                    $visit($v, $nextPrefix, $depth + 1);
                }
            }
        };
        $visit($decoded, '', 0);
        return $out;
    }

    public static function extractStatusDetails(array $decoded): array {
        $nested = null;
        foreach (['data', 'order', 'result', 'response'] as $k) {
            if (isset($decoded[$k]) && is_array($decoded[$k])) {
                $nested = $decoded[$k];
                break;
            }
        }

        $reasonKeys = ['failure_reason', 'rejection_reason', 'reject_reason', 'error_message', 'reason', 'remark', 'remarks', 'status_message', 'message', 'msg', 'error', 'details'];
        $reason = self::pickFirstNonEmptyString($nested, $reasonKeys);
        if ($reason === '') {
            $reason = self::pickFirstNonEmptyString($decoded, $reasonKeys);
        }

        $resultFields = self::extractNonSensitiveResultFields($decoded);

        $specificStatus = self::pickFirstNonEmptyString($nested, ['order_status', 'application_status', 'exam_status', 'result_status', 'status', 'state']);
        if ($specificStatus === '') {
            $specificStatus = self::pickFirstNonEmptyString($decoded, ['order_status', 'application_status', 'exam_status', 'result_status', 'state']);
        }
        $topStatus = self::pickFirstNonEmptyString($decoded, ['status']);
        $stringResult = self::pickFirstNonEmptyString($nested, ['result', 'exam_result']);
        if ($stringResult === '') {
            $stringResult = self::pickFirstNonEmptyString($decoded, ['result', 'exam_result']);
        }
        $candidateRaw = $specificStatus !== '' ? $specificStatus : ($topStatus !== '' ? $topStatus : $stringResult);

        $isErrorEnvelope = strtoupper($candidateRaw) === 'ERROR' || (!empty($decoded['error']) && $specificStatus === '' && $topStatus === '');
        if ($isErrorEnvelope && ($reason === '' || preg_match('/\b(INVALID\s+API\s+KEY|UNAUTHORIZED|API\s+KEY|MISSING\s+ORDER|ORDER[_\s]+NOT[_\s]+FOUND|RATE\s+LIMIT|TOO\s+MANY\s+REQUESTS|DATABASE\s+ERROR)\b/i', $reason))) {
            return [
                'recognized' => false,
                'normalized_status' => null,
                'raw_status' => $candidateRaw !== '' ? $candidateRaw : 'ERROR',
                'message' => $reason !== '' ? $reason : 'Provider returned API/lookup error response.',
                'result_summary' => '',
                'result_fields' => $resultFields,
                'is_lookup_error' => true,
            ];
        }

        $normalized = $candidateRaw !== '' ? self::parseStatusToken($candidateRaw) : null;
        if ($normalized === null && $stringResult !== '') {
            $normalized = self::parseStatusToken($stringResult);
        }
        if ($normalized === null && strtoupper($candidateRaw) === 'ERROR' && $reason !== '') {
            $normalized = 'FAILED';
        }
        if ($normalized === 'SUCCESS' && (!empty($decoded['error']) || !empty($nested['error']) || !empty($nested['failure_reason']) || !empty($nested['rejection_reason']))) {
            $normalized = 'FAILED';
        }

        $scoreText = self::pickFirstNonEmptyString($nested, ['score', 'marks', 'obtained_marks', 'percentage']);
        if ($scoreText === '') {
            $scoreText = self::pickFirstNonEmptyString($decoded, ['score', 'marks', 'obtained_marks', 'percentage']);
        }
        $primaryResult = self::pickFirstNonEmptyString($nested, ['result', 'exam_result', 'result_status', 'result_text', 'result_details', 'otp', 'new_password']);
        if ($primaryResult === '') {
            $primaryResult = self::pickFirstNonEmptyString($decoded, ['result', 'exam_result', 'result_status', 'result_text', 'result_details', 'otp', 'new_password']);
        }

        $parts = [];
        if ($primaryResult !== '') $parts[] = $primaryResult;
        if ($scoreText !== '') $parts[] = "Score: $scoreText";
        if ($reason !== '' && !in_array(strtolower($reason), array_map('strtolower', $parts), true)) {
            $parts[] = $reason;
        }
        $resultSummary = count($parts) > 0 ? implode(' · ', $parts) : ($candidateRaw !== '' ? $candidateRaw : '');

        return [
            'recognized' => $normalized !== null,
            'normalized_status' => $normalized,
            'raw_status' => $candidateRaw !== '' ? $candidateRaw : $stringResult,
            'message' => $reason,
            'result_summary' => substr($resultSummary, 0, 250),
            'result_fields' => $resultFields,
            'is_lookup_error' => false,
        ];
    }

    public static function checkBalance(): array {
        $cfg = self::getConfig();
        if ($cfg['api_key'] === '' || str_starts_with($cfg['api_key'], 'REPLACE_')) {
            throw new RuntimeException('LL API key is not configured.');
        }
        $url = $cfg['base_url'] . '/balance.php?api_key=' . urlencode($cfg['api_key']);
        $res = self::curlRequest('GET', $url, null, [], $cfg['timeout'], 'BALANCE_CHECK');
        $balance = $res['data']['balance'] ?? null;
        return [
            'balance' => $balance,
            'payload' => $res['data'],
        ];
    }

    public static function submitLlExam(string $applicationNumber, string $dob, string $portalPassword, string $customPhotoBase64, string $internalOrderId): array {
        return self::postJson('/ll_submit.php', [
            'applicationNumber' => $applicationNumber,
            'type' => 'exam',
            'dob' => $dob,
            'password' => $portalPassword,
            'customPhoto' => $customPhotoBase64,
        ], $internalOrderId);
    }

    public static function submitPasswordReset(string $applicationNumber, string $internalOrderId): array {
        return self::postJson('/ll_submit.php', [
            'applicationNumber' => $applicationNumber,
            'type' => 'resend',
        ], $internalOrderId);
    }

    public static function checkStatus(string $providerOrderId, string $internalOrderId): array {
        $cfg = self::getConfig();
        if ($cfg['api_key'] === '' || str_starts_with($cfg['api_key'], 'REPLACE_')) {
            throw new RuntimeException('LL API key is not configured.');
        }
        $url = $cfg['base_url'] . '/ll_status.php?api_key=' . urlencode($cfg['api_key']) . '&order_id=' . urlencode($providerOrderId);
        $res = self::curlRequest('GET', $url, null, [], $cfg['timeout'], $internalOrderId);
        $details = self::extractStatusDetails($res['data']);
        return [
            'recognized' => $details['recognized'],
            'normalized_status' => $details['normalized_status'],
            'raw_status' => $details['raw_status'],
            'message' => $details['message'],
            'result_summary' => $details['result_summary'],
            'result_fields' => $details['result_fields'],
            'is_lookup_error' => $details['is_lookup_error'],
            'payload' => $res['data'],
        ];
    }

    public static function syncApplicationRow(int $applicationId, ?string $overrideProviderOrderId = null, ?int $adminId = null): array {
        $pdo = db();
        if ($overrideProviderOrderId !== null && trim($overrideProviderOrderId) !== '') {
            $pdo->prepare('UPDATE applications SET provider_order_id = ? WHERE id = ?')
                ->execute([trim($overrideProviderOrderId), $applicationId]);
        }

        $stmt = $pdo->prepare('SELECT * FROM applications WHERE id = ? LIMIT 1');
        $stmt->execute([$applicationId]);
        $app = $stmt->fetch();
        if (!$app) {
            throw new RuntimeException('Application not found.');
        }
        if (empty($app['provider_order_id'])) {
            return [
                'id' => (int)$app['id'],
                'updated' => false,
                'status' => $app['status'],
                'provider_raw_status' => $app['provider_raw_status'] ?? '',
                'outcome' => 'MISSING_ORDER_ID',
                'error' => 'Missing CSC1.TOP provider_order_id.',
                'refund_txn_ref' => $app['refund_txn_id'] ?? null,
            ];
        }

        try {
            $res = self::checkStatus((string)$app['provider_order_id'], (string)$app['internal_order_id']);
        } catch (Throwable $e) {
            // Timeout, invalid JSON, or HTTP error: preserve existing application status cleanly
            $pdo->prepare('UPDATE applications SET last_synced_at = NOW() WHERE id = ?')->execute([$app['id']]);
            return [
                'id' => (int)$app['id'],
                'updated' => false,
                'status' => $app['status'],
                'provider_raw_status' => $app['provider_raw_status'] ?? '',
                'outcome' => str_starts_with($e->getMessage(), 'API_TIMEOUT') ? 'API_TIMEOUT' : (str_starts_with($e->getMessage(), 'INVALID_JSON') ? 'INVALID_JSON' : 'HTTP_ERROR'),
                'error' => $e->getMessage(),
                'refund_txn_ref' => $app['refund_txn_id'] ?? null,
            ];
        }

        if (!$res['recognized'] || $res['normalized_status'] === null) {
            $rawVisible = $res['raw_status'] !== '' ? $res['raw_status'] : ($app['provider_raw_status'] ?? '');
            $pdo->prepare('UPDATE applications SET provider_raw_status = ?, last_synced_at = NOW() WHERE id = ?')
                ->execute([$rawVisible !== '' ? $rawVisible : null, $app['id']]);
            return [
                'id' => (int)$app['id'],
                'updated' => false,
                'status' => $app['status'],
                'provider_raw_status' => $rawVisible,
                'outcome' => 'UNKNOWN_STATUS',
                'error' => $res['message'] !== '' ? $res['message'] : 'Unrecognized provider status; kept current status.',
                'refund_txn_ref' => $app['refund_txn_id'] ?? null,
            ];
        }

        $newStatus = $res['normalized_status'];
        $rawStatus = $res['raw_status'] !== '' ? $res['raw_status'] : $newStatus;
        $failureReason = $newStatus === 'FAILED' ? ($res['message'] !== '' ? $res['message'] : 'Confirmed failure from CSC1.TOP provider') : null;
        $resultSummary = $res['result_summary'] !== '' ? $res['result_summary'] : ($newStatus === 'SUCCESS' ? $rawStatus : null);
        $resultPayloadJson = json_encode([
            'fields' => $res['result_fields'] ?? [],
            'raw' => Security::redactSecrets($res['payload'] ?? []),
        ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

        $pdo->beginTransaction();
        try {
            $lockStmt = $pdo->prepare('SELECT * FROM applications WHERE id = ? LIMIT 1 FOR UPDATE');
            $lockStmt->execute([$app['id']]);
            $locked = $lockStmt->fetch();
            if (!$locked) {
                $pdo->commit();
                return ['id' => (int)$app['id'], 'updated' => false, 'status' => $app['status'], 'outcome' => 'NOT_FOUND'];
            }

            $prevStatus = $locked['status'];
            $pdo->prepare(
                'UPDATE applications
                 SET status = ?, provider_raw_status = ?, failure_reason = ?, result_summary = ?, result_payload_json = ?,
                     completed_at = CASE WHEN ? IN ("SUCCESS", "FAILED") THEN COALESCE(completed_at, NOW()) ELSE completed_at END,
                     last_synced_at = NOW()
                 WHERE id = ?'
            )->execute([$newStatus, $rawStatus, $failureReason, $resultSummary, $resultPayloadJson, $newStatus, $locked['id']]);

            if ($newStatus === 'SUCCESS' && $prevStatus !== 'SUCCESS') {
                $notifExtra = $resultSummary ? " ($resultSummary)" : '';
                NotificationService::send(
                    (int)$locked['user_id'],
                    'APP_SUCCESS',
                    'Application Successful',
                    'Application ' . $locked['application_number'] . " completed$notifExtra. Result and screenshot ready.",
                    $locked['internal_order_id']
                );
            }
            $pdo->commit();
        } catch (Throwable $txErr) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $txErr;
        }

        $refundTxnRef = $app['refund_txn_id'] ?? null;
        if ($newStatus === 'FAILED') {
            $refundTxnRef = RefundService::processAutomaticRefund((int)$app['id']) ?? $refundTxnRef;
        }

        if ($adminId !== null) {
            AuditService::log('ADMIN', $adminId, 'ADMIN_STATUS_RECONCILED', 'APPLICATION', $app['internal_order_id'], "Synced to $newStatus ($rawStatus)");
        }

        return [
            'id' => (int)$app['id'],
            'updated' => true,
            'status' => $newStatus,
            'provider_raw_status' => $rawStatus,
            'failure_reason' => $failureReason,
            'result_summary' => $resultSummary,
            'result_fields' => $res['result_fields'] ?? [],
            'outcome' => 'OK',
            'refund_txn_ref' => $refundTxnRef,
        ];
    }

    private static function isImageBytes(string $bytes): bool {
        return str_starts_with($bytes, "\x89PNG")
            || str_starts_with($bytes, "\xFF\xD8\xFF")
            || str_starts_with($bytes, "GIF8")
            || (strlen($bytes) >= 12 && substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP');
    }

    public static function fetchScreenshot(string $providerOrderId, bool $download = false): array {
        $cfg = self::getConfig();
        if ($cfg['api_key'] === '' || str_starts_with($cfg['api_key'], 'REPLACE_')) {
            throw new RuntimeException('LL API key is not configured.');
        }
        $url = $cfg['base_url'] . '/ll_screenshot.php?api_key=' . urlencode($cfg['api_key']) . '&order_id=' . urlencode($providerOrderId) . ($download ? '&download=1' : '');
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $cfg['timeout'],
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 3,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $body = curl_exec($ch);
        $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $contentType = strtolower((string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE));
        $err = curl_error($ch);
        curl_close($ch);

        if (!is_string($body) || $body === '') {
            throw new RuntimeException('Unable to retrieve screenshot from provider: ' . ($err ?: "HTTP $httpCode"));
        }

        $trimmed = ltrim($body);
        if (str_contains($contentType, 'application/json') || str_starts_with($trimmed, '{')) {
            $decoded = json_decode($trimmed, true);
            if (is_array($decoded)) {
                $nested = null;
                foreach (['data', 'order', 'result', 'response'] as $k) {
                    if (isset($decoded[$k]) && is_array($decoded[$k])) {
                        $nested = $decoded[$k];
                        break;
                    }
                }
                foreach (['image', 'screenshot', 'screenshot_base64', 'base64', 'data'] as $k) {
                    $val = self::pickFirstNonEmptyString($nested, [$k]) ?: self::pickFirstNonEmptyString($decoded, [$k]);
                    if (preg_match('/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i', $val, $m)) {
                        $bin = base64_decode($m[2], true);
                        if ($bin !== false) {
                            return ['content_type' => $m[1], 'body' => $bin];
                        }
                    }
                    if (strlen($val) > 100 && preg_match('/^[A-Za-z0-9+\/=]+$/', $val)) {
                        $bin = base64_decode($val, true);
                        if ($bin !== false && self::isImageBytes($bin)) {
                            return ['content_type' => 'image/png', 'body' => $bin];
                        }
                    }
                }
                foreach (['url', 'screenshot_url', 'screenshotUrl', 'image_url', 'imageUrl', 'screenshot', 'image'] as $k) {
                    $imgUrl = self::pickFirstNonEmptyString($nested, [$k]) ?: self::pickFirstNonEmptyString($decoded, [$k]);
                    if (preg_match('/^https:\/\//i', $imgUrl)) {
                        $ch2 = curl_init($imgUrl);
                        curl_setopt_array($ch2, [
                            CURLOPT_RETURNTRANSFER => true,
                            CURLOPT_TIMEOUT => $cfg['timeout'],
                            CURLOPT_FOLLOWLOCATION => true,
                            CURLOPT_MAXREDIRS => 2,
                            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
                            CURLOPT_SSL_VERIFYPEER => true,
                        ]);
                        $b2 = curl_exec($ch2);
                        $c2 = (int)curl_getinfo($ch2, CURLINFO_HTTP_CODE);
                        $ct2 = (string)curl_getinfo($ch2, CURLINFO_CONTENT_TYPE);
                        curl_close($ch2);
                        if (is_string($b2) && $c2 >= 200 && $c2 < 300 && (str_starts_with(strtolower($ct2), 'image/') || self::isImageBytes($b2))) {
                            return ['content_type' => $ct2 ?: 'image/png', 'body' => $b2];
                        }
                    }
                }
                $msg = self::pickFirstNonEmptyString($nested, ['error', 'message', 'msg', 'reason'])
                    ?: self::pickFirstNonEmptyString($decoded, ['error', 'message', 'msg', 'reason']);
                throw new RuntimeException($msg !== '' ? $msg : "Provider screenshot unavailable (HTTP $httpCode)");
            }
        }

        if ($httpCode < 200 || $httpCode >= 300 || (!str_starts_with($contentType, 'image/') && !self::isImageBytes($body))) {
            throw new RuntimeException('Unable to retrieve screenshot image from provider: ' . ($err ?: "HTTP $httpCode"));
        }
        return ['content_type' => str_starts_with($contentType, 'image/') ? $contentType : 'image/png', 'body' => $body];
    }

    private static function postJson(string $path, array $payload, string $referenceId): array {
        $cfg = self::getConfig();
        if ($cfg['api_key'] === '') {
            throw new RuntimeException('LL API key is not configured.');
        }
        $url = $cfg['base_url'] . $path;
        $headers = [
            'Accept: application/json',
            'Content-Type: application/json',
            'X-API-Key: ' . $cfg['api_key'],
        ];
        $timeout = max(45, $cfg['timeout']);
        return self::curlRequest('POST', $url, json_encode($payload), $headers, $timeout, $referenceId, $payload);
    }

    private static function curlRequest(string $method, string $url, ?string $body, array $headers, int $timeout, string $referenceId, array $rawPayloadForRedaction = []): array {
        $start = microtime(true);
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        if ($body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        }
        $response = curl_exec($ch);
        $errno = curl_errno($ch);
        $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        $durationMs = (int)round((microtime(true) - $start) * 1000);

        if ($response === false || $errno === CURLE_OPERATION_TIMEDOUT) {
            $label = $errno === CURLE_OPERATION_TIMEDOUT ? 'API_TIMEOUT: Provider request timed out.' : 'NETWORK_ERROR: ' . ($err ?: 'cURL error');
            self::logApiCall('CSC_LL_API', $url, $method, $referenceId, $httpCode, $rawPayloadForRedaction, '', $durationMs, $label);
            throw new RuntimeException($label);
        }

        $decoded = is_string($response) ? json_decode($response, true) : null;
        if (!is_array($decoded)) {
            $errMsg = 'INVALID_JSON: Provider returned non-JSON response (HTTP ' . $httpCode . ')';
            self::logApiCall('CSC_LL_API', $url, $method, $referenceId, $httpCode, $rawPayloadForRedaction, (string)$response, $durationMs, $errMsg);
            throw new RuntimeException($errMsg);
        }

        self::logApiCall('CSC_LL_API', $url, $method, $referenceId, $httpCode, $rawPayloadForRedaction, (string)$response, $durationMs, $httpCode >= 400 ? "HTTP_$httpCode" : $err);

        $providerMsg = self::pickFirstNonEmptyString($decoded, ['message', 'error', 'reason', 'msg']);
        if ($httpCode < 200 || $httpCode >= 300) {
            $prefix = in_array($httpCode, [400, 401, 402, 403, 404, 422], true) ? 'PROVIDER_REJECTED' : 'HTTP_ERROR';
            throw new RuntimeException("$prefix (HTTP $httpCode): " . ($providerMsg !== '' ? $providerMsg : "Provider HTTP $httpCode"));
        }
        return ['http_code' => $httpCode, 'data' => $decoded];
    }

    private static function logApiCall(string $provider, string $endpoint, string $method, string $ref, int $httpCode, array $req, string $res, int $durationMs, string $err): void {
        $redactedEndpoint = preg_replace('/(api_key|user_token|password|token)=[^&]+/i', '$1=[REDACTED]', $endpoint);
        $redactedResponse = preg_replace('/("(?:api_key|apiKey|user_token|password|portal_password|customPhoto|dob)"\s*:\s*")[^"]*(")/i', '$1[REDACTED]$2', $res);
        $redactedResponse = preg_replace('/(api_key|user_token)=[^&\s"\']+/i', '$1=[REDACTED]', (string)$redactedResponse);

        $stmt = db()->prepare(
            'INSERT INTO api_logs (provider, endpoint, method, reference_id, http_status, request_redacted, response_redacted, duration_ms, error_message)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $provider,
            $redactedEndpoint,
            $method,
            $ref,
            $httpCode,
            json_encode(Security::redactSecrets($req)),
            substr((string)$redactedResponse, 0, 8000),
            $durationMs,
            $err !== '' ? substr($err, 0, 250) : null,
        ]);
    }
}
