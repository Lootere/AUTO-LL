<?php
declare(strict_types=1);

final class RefundService {
    public static function processAutomaticRefund(int $applicationId): ?string {
        $pdo = db();
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare('SELECT * FROM applications WHERE id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$applicationId]);
            $app = $stmt->fetch();

            if (!$app || $app['status'] !== 'FAILED' || $app['refund_status'] === 'REFUNDED') {
                $pdo->commit();
                return null;
            }

            $amount = (float)$app['customer_price_snapshot'];
            $txn = WalletService::applyLedgerEntry(
                (int)$app['user_id'],
                'AUTO_REFUND',
                'CREDIT',
                $amount,
                'auto_refund_app_' . $app['internal_order_id'],
                'Automatic Refund for failed order ' . $app['internal_order_id'],
                'APPLICATION',
                $app['internal_order_id']
            );

            $pdo->prepare(
                'INSERT INTO refunds (application_id, user_id, wallet_txn_id, refund_txn_ref, amount, reason, provider_refund_status)
                 VALUES (?, ?, ?, ?, ?, ?, "PENDING_CHECK")'
            )->execute([
                $app['id'],
                $app['user_id'],
                $txn['id'],
                $txn['txn_ref'],
                number_format($amount, 2, '.', ''),
                $app['failure_reason'] ?: 'Confirmed provider failure',
            ]);

            $pdo->prepare('UPDATE applications SET refund_status = "REFUNDED", refund_txn_id = ? WHERE id = ?')
                ->execute([$txn['txn_ref'], $app['id']]);

            NotificationService::send(
                (int)$app['user_id'],
                'REFUND_COMPLETED',
                'Automatic Refund Completed',
                'INR ' . number_format($amount, 2) . ' refunded to wallet for failed application ' . $app['application_number'] . '.',
                $app['internal_order_id']
            );

            AuditService::log('SYSTEM', null, 'AUTO_REFUND_ISSUED', 'APPLICATION', $app['internal_order_id'], 'Confirmed FAILED status', [
                'refund_txn_ref' => $txn['txn_ref'],
                'amount' => $amount,
            ]);

            $pdo->commit();
            return $txn['txn_ref'];
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }
}
