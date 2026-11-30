<?php
declare(strict_types=1);

final class WalletService {
    public static function getBalance(int $userId): string {
        $stmt = db()->prepare('SELECT balance FROM wallets WHERE user_id = ? LIMIT 1');
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        return $row ? number_format((float)$row['balance'], 2, '.', '') : '0.00';
    }

    public static function applyLedgerEntry(
        int $userId,
        string $txnType,
        string $direction,
        float $amount,
        string $idempotencyKey,
        string $description,
        ?string $referenceType = null,
        ?string $referenceId = null,
        ?int $adminId = null
    ): array {
        if ($amount <= 0) {
            throw new InvalidArgumentException('Transaction amount must be positive.');
        }

        $pdo = db();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            $dupStmt = $pdo->prepare('SELECT * FROM wallet_transactions WHERE idempotency_key = ? LIMIT 1');
            $dupStmt->execute([$idempotencyKey]);
            $existing = $dupStmt->fetch();
            if ($existing) {
                if ($startedTx) {
                    $pdo->commit();
                }
                return $existing;
            }

            $walletStmt = $pdo->prepare('SELECT id, balance FROM wallets WHERE user_id = ? FOR UPDATE');
            $walletStmt->execute([$userId]);
            $wallet = $walletStmt->fetch();
            if (!$wallet) {
                throw new RuntimeException('Customer wallet record not found.');
            }

            $before = (float)$wallet['balance'];
            if ($direction === 'DEBIT' && $before < $amount) {
                throw new RuntimeException('Insufficient wallet balance.');
            }
            $after = $direction === 'CREDIT' ? round($before + $amount, 2) : round($before - $amount, 2);
            if ($after < 0) {
                throw new RuntimeException('Negative wallet balance prevented.');
            }

            $upd = $pdo->prepare('UPDATE wallets SET balance = ? WHERE id = ?');
            $upd->execute([number_format($after, 2, '.', ''), $wallet['id']]);

            $txnRef = 'WTX' . date('YmdHis') . strtoupper(bin2hex(random_bytes(4)));
            $ins = $pdo->prepare(
                'INSERT INTO wallet_transactions
                (wallet_id, user_id, txn_ref, idempotency_key, txn_type, direction, amount, balance_before, balance_after, status, reference_type, reference_id, description, created_by_admin_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, "COMPLETED", ?, ?, ?, ?)'
            );
            $ins->execute([
                $wallet['id'],
                $userId,
                $txnRef,
                $idempotencyKey,
                $txnType,
                $direction,
                number_format($amount, 2, '.', ''),
                number_format($before, 2, '.', ''),
                number_format($after, 2, '.', ''),
                $referenceType,
                $referenceId,
                $description,
                $adminId,
            ]);

            $txnId = (int)$pdo->lastInsertId();
            if ($startedTx) {
                $pdo->commit();
            }

            return [
                'id' => $txnId,
                'txn_ref' => $txnRef,
                'balance_before' => $before,
                'balance_after' => $after,
            ];
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }
}
