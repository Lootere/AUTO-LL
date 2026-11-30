<?php
declare(strict_types=1);

final class PaymentGatewayService {
    public static function getConfig(): array {
        global $CONFIG;
        $baseUrl = app_setting('upi_gateway_base_url', $CONFIG['upi_gateway']['base_url'] ?? 'https://upi.esevaprint.us.cc/api');
        $dbToken = app_setting('upi_gateway_user_token', '');
        $token = $dbToken !== '' ? $dbToken : ($CONFIG['upi_gateway']['user_token'] ?? '');
        return [
            'base_url' => rtrim($baseUrl, '/'),
            'user_token' => $token,
            'timeout' => (int)($CONFIG['upi_gateway']['timeout_seconds'] ?? 20),
        ];
    }

    public static function createOrder(int $userId, string $customerMobile, float $amount, string $redirectUrl): array {
        $cfg = self::getConfig();
        if ($cfg['user_token'] === '' || str_starts_with($cfg['user_token'], 'REPLACE_')) {
            throw new RuntimeException('Payment gateway token is not configured.');
        }

        $merchantOrderId = 'PAY' . date('YmdHis') . strtoupper(bin2hex(random_bytes(4)));
        $stmt = db()->prepare(
            'INSERT INTO payment_orders (user_id, merchant_order_id, amount, status) VALUES (?, ?, ?, "CREATED")'
        );
        $stmt->execute([$userId, $merchantOrderId, number_format($amount, 2, '.', '')]);

        $postFields = http_build_query([
            'customer_mobile' => $customerMobile,
            'user_token' => $cfg['user_token'],
            'amount' => number_format($amount, 2, '.', ''),
            'order_id' => $merchantOrderId,
            'redirect_url' => $redirectUrl,
            'remark1' => 'LL Portal Wallet Deposit',
            'remark2' => (string)$userId,
        ]);

        $url = $cfg['base_url'] . '/create-order';
        $res = self::postForm($url, $postFields, $cfg['timeout'], $merchantOrderId);

        if (empty($res['status']) || empty($res['result']['payment_url'])) {
            db()->prepare('UPDATE payment_orders SET status = "FAILED" WHERE merchant_order_id = ?')->execute([$merchantOrderId]);
            throw new RuntimeException((string)($res['message'] ?? 'Gateway order creation failed.'));
        }

        $gatewayOrderId = (string)($res['result']['orderId'] ?? $merchantOrderId);
        $paymentUrl = (string)$res['result']['payment_url'];

        $upd = db()->prepare(
            'UPDATE payment_orders SET gateway_order_id = ?, payment_url = ?, status = "PENDING" WHERE merchant_order_id = ?'
        );
        $upd->execute([$gatewayOrderId, $paymentUrl, $merchantOrderId]);

        return [
            'merchant_order_id' => $merchantOrderId,
            'gateway_order_id' => $gatewayOrderId,
            'payment_url' => $paymentUrl,
        ];
    }

    public static function verifyAndCreditOrder(string $orderIdentifier): array {
        $cfg = self::getConfig();
        $pdo = db();
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare(
                'SELECT * FROM payment_orders WHERE merchant_order_id = ? OR gateway_order_id = ? LIMIT 1 FOR UPDATE'
            );
            $stmt->execute([$orderIdentifier, $orderIdentifier]);
            $order = $stmt->fetch();
            if (!$order) {
                throw new RuntimeException('Payment order not found.');
            }
            if ((int)$order['wallet_credited'] === 1 && $order['status'] === 'COMPLETED') {
                $pdo->commit();
                return ['status' => 'COMPLETED', 'already_credited' => true];
            }

            $lookupOrderId = $order['gateway_order_id'] ?: $order['merchant_order_id'];
            $postFields = http_build_query([
                'user_token' => $cfg['user_token'],
                'order_id' => $lookupOrderId,
            ]);
            $res = self::postForm($cfg['base_url'] . '/check-order-status', $postFields, $cfg['timeout'], $order['merchant_order_id']);
            $txnStatus = strtoupper((string)($res['result']['txnStatus'] ?? $res['status'] ?? 'PENDING'));

            if ($txnStatus === 'COMPLETED') {
                $gatewayRef = (string)($res['result']['utr'] ?? $res['result']['txnId'] ?? $lookupOrderId);
                $txn = WalletService::applyLedgerEntry(
                    (int)$order['user_id'],
                    'DEPOSIT',
                    'CREDIT',
                    (float)$order['amount'],
                    'deposit_' . $order['merchant_order_id'],
                    'UPI Wallet Deposit (' . $order['merchant_order_id'] . ')',
                    'PAYMENT_ORDER',
                    $order['merchant_order_id']
                );

                $upd = $pdo->prepare(
                    'UPDATE payment_orders SET status = "COMPLETED", gateway_txn_status = ?, gateway_reference = ?, wallet_credited = 1, wallet_txn_id = ?, verified_at = NOW(), last_checked_at = NOW() WHERE id = ?'
                );
                $upd->execute([$txnStatus, $gatewayRef, $txn['id'], $order['id']]);

                NotificationService::send(
                    (int)$order['user_id'],
                    'WALLET_CREDITED',
                    'Wallet Credited',
                    'Your wallet was credited with INR ' . number_format((float)$order['amount'], 2) . ' via UPI.',
                    $order['merchant_order_id']
                );
                $pdo->commit();
                return ['status' => 'COMPLETED', 'already_credited' => false, 'txn_ref' => $txn['txn_ref']];
            }

            $newStatus = ($txnStatus === 'FAILED' || $txnStatus === 'ERROR') ? 'FAILED' : 'PENDING';
            $pdo->prepare('UPDATE payment_orders SET status = ?, gateway_txn_status = ?, last_checked_at = NOW() WHERE id = ?')
                ->execute([$newStatus, $txnStatus, $order['id']]);
            $pdo->commit();
            return ['status' => $newStatus, 'already_credited' => false];
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    private static function postForm(string $url, string $postFields, int $timeout, string $refId): array {
        $start = microtime(true);
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $postFields,
            CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded'],
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $response = curl_exec($ch);
        $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        $durationMs = (int)round((microtime(true) - $start) * 1000);

        $redactedFields = preg_replace('/user_token=[^&]+/', 'user_token=[REDACTED]', $postFields);
        db()->prepare(
            'INSERT INTO api_logs (provider, endpoint, method, reference_id, http_status, request_redacted, response_redacted, duration_ms, error_message)
             VALUES ("UPI_GATEWAY", ?, "POST", ?, ?, ?, ?, ?, ?)'
        )->execute([$url, $refId, $httpCode, $redactedFields, substr((string)$response, 0, 8000), $durationMs, $err ?: null]);

        $decoded = is_string($response) ? json_decode($response, true) : null;
        if ($response === false || $httpCode < 200 || $httpCode >= 300 || !is_array($decoded)) {
            throw new RuntimeException('Payment gateway request failed (' . ($err ?: "HTTP $httpCode") . ')');
        }
        return $decoded;
    }
}
