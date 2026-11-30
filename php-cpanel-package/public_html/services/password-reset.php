<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$price = (float)app_setting('password_reset_price', '10.00');
$providerRate = (float)app_setting('password_reset_provider_rate', '5.00');
$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        Security::verifyCsrf($_POST['csrf_token'] ?? '');

        $appNo = strtoupper(trim((string)($_POST['application_number'] ?? '')));
        if (!preg_match('/^[A-Z0-9\-\/]{5,40}$/', $appNo)) {
            throw new RuntimeException('Enter a valid Application Number.');
        }

        $internalOrderId = 'PR' . date('YmdHis') . strtoupper(bin2hex(random_bytes(3)));
        $pdo = db();
        $pdo->beginTransaction();

        WalletService::applyLedgerEntry(
            $customerId,
            'SERVICE_DEBIT',
            'DEBIT',
            $price,
            'svc_debit_' . $internalOrderId,
            'Password Reset (' . $appNo . ')',
            'APPLICATION',
            $internalOrderId
        );

        $ins = $pdo->prepare(
            'INSERT INTO applications
            (user_id, internal_order_id, service_type, provider_operation, application_number, customer_price_snapshot, provider_rate_snapshot, status)
             VALUES (?, ?, "PASSWORD_RESET", "resend", ?, ?, ?, "SUBMITTING")'
        );
        $ins->execute([$customerId, $internalOrderId, $appNo, number_format($price, 2, '.', ''), number_format($providerRate, 2, '.', '')]);
        $appId = (int)$pdo->lastInsertId();
        $pdo->commit();

        try {
            $apiRes = LlApiService::submitPasswordReset($appNo, $internalOrderId);
            $providerOrderId = LlApiService::extractProviderOrderId($apiRes['data']);
            if ($providerOrderId === '') {
                throw new RuntimeException('Provider did not return an order_id; held in PENDING_REVIEW without refund.');
            }
            $rawStatus = is_string($apiRes['data']['status'] ?? null) ? $apiRes['data']['status'] : 'PENDING';
            db()->prepare('UPDATE applications SET provider_order_id = ?, status = "PENDING", provider_raw_status = ?, last_synced_at = NOW() WHERE id = ?')
                ->execute([$providerOrderId, $rawStatus, $appId]);

            header('Location: /applications/index.php?tab=pending');
            exit;
        } catch (Throwable $apiErr) {
            db()->prepare('UPDATE applications SET status = "PENDING_REVIEW", failure_reason = ? WHERE id = ?')
                ->execute(['Provider handoff pending verification: ' . $apiErr->getMessage(), $appId]);
            $error = 'Application recorded (' . $internalOrderId . ') and held in PENDING_REVIEW: ' . $apiErr->getMessage();
        }
    } catch (Throwable $e) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        $error = $e->getMessage();
    }
}

$pageTitle = 'Password Reset';
require dirname(__DIR__) . '/includes/layout_top.php';
?>
<div class="max-w-xl rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-5">
  <div class="flex items-center justify-between border-b border-slate-800 pb-4">
    <div>
      <h2 class="text-lg font-bold text-white">PASSWORD RESET</h2>
      <p class="text-xs text-slate-400">CSC1.TOP Operation: type=resend</p>
    </div>
    <div class="text-xl font-bold font-mono text-blue-400">INR <?= number_format($price, 2) ?></div>
  </div>
  <?php if ($error): ?><div class="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-sm text-rose-300"><?= e($error) ?></div><?php endif; ?>
  <form method="post" class="space-y-4">
    <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
    <div>
      <label class="block text-xs text-slate-300 mb-1">Application Number</label>
      <input type="text" name="application_number" required placeholder="e.g. 5185912026" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2.5 text-sm text-white">
    </div>
    <button type="submit" class="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white">Submit Password Reset (INR <?= number_format($price, 2) ?>)</button>
  </form>
</div>
<?php require dirname(__DIR__) . '/includes/layout_bottom.php'; ?>
