<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$adminId = Security::requireAdmin();

$message = '';
$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        Security::verifyCsrf($_POST['csrf_token'] ?? '');
        $action = (string)($_POST['action'] ?? '');
        if ($action === 'sync_one') {
            $appId = (int)($_POST['application_id'] ?? 0);
            $overrideProviderId = trim((string)($_POST['provider_order_id'] ?? ''));
            $res = LlApiService::syncApplicationRow($appId, $overrideProviderId !== '' ? $overrideProviderId : null, $adminId);
            $message = sprintf(
                'Order #%d synced -> %s (Provider: %s, Outcome: %s%s)',
                $appId,
                $res['status'] ?? '-',
                $res['provider_raw_status'] ?: '-',
                $res['outcome'] ?? 'OK',
                !empty($res['refund_txn_ref']) ? ', Refunded: ' . $res['refund_txn_ref'] : ''
            );
            if (!empty($res['error'])) {
                $error = (string)$res['error'];
            }
        } elseif ($action === 'sync_pending') {
            $pendingRows = db()->query(
                'SELECT id FROM applications WHERE status IN ("SUBMITTING", "PENDING", "PENDING_REVIEW") AND provider_order_id IS NOT NULL ORDER BY id ASC LIMIT 50'
            )->fetchAll();
            $checked = 0;
            $updated = 0;
            foreach ($pendingRows as $row) {
                $checked++;
                $res = LlApiService::syncApplicationRow((int)$row['id'], null, $adminId);
                if (!empty($res['updated'])) {
                    $updated++;
                }
            }
            $message = "Checked $checked pending order(s); synchronized $updated via CSC1.TOP ll_status.php.";
        }
    } catch (Throwable $e) {
        $error = $e->getMessage();
    }
}

$filter = $_GET['status'] ?? 'all';
$where = match ($filter) {
    'pending' => 'WHERE a.status IN ("SUBMITTING", "PENDING", "PENDING_REVIEW")',
    'success' => 'WHERE a.status = "SUCCESS"',
    'failed' => 'WHERE a.status = "FAILED"',
    default => '',
};

$apps = db()->query(
    "SELECT a.id, a.internal_order_id, a.provider_order_id, a.service_type, a.application_number,
            a.customer_price_snapshot, a.provider_rate_snapshot, a.status, a.provider_raw_status,
            a.failure_reason, a.result_summary, a.refund_status, a.refund_txn_id, a.last_synced_at, a.created_at,
            u.full_name, u.mobile
     FROM applications a JOIN users u ON u.id = a.user_id $where ORDER BY a.id DESC LIMIT 200"
)->fetchAll();

$apiLogs = db()->query(
    'SELECT id, endpoint, method, reference_id, http_status, response_redacted, error_message, duration_ms, created_at
     FROM api_logs WHERE provider = "CSC_LL_API" ORDER BY id DESC LIMIT 25'
)->fetchAll();

$pageTitle = 'Applications & Reconciliation';
require __DIR__ . '/includes/admin_top.php';
?>
<?php if ($message): ?><div class="mb-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300"><?= e($message) ?></div><?php endif; ?>
<?php if ($error): ?><div class="mb-4 rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300"><?= e($error) ?></div><?php endif; ?>

<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
  <div class="flex gap-2 bg-[#0F172A] p-1 rounded-lg border border-slate-800 text-xs">
    <a href="?status=all" class="px-3 py-1.5 rounded <?= $filter === 'all' ? 'bg-blue-600 text-white' : 'text-slate-400' ?>">All</a>
    <a href="?status=pending" class="px-3 py-1.5 rounded <?= $filter === 'pending' ? 'bg-blue-600 text-white' : 'text-slate-400' ?>">Pending</a>
    <a href="?status=success" class="px-3 py-1.5 rounded <?= $filter === 'success' ? 'bg-blue-600 text-white' : 'text-slate-400' ?>">Success</a>
    <a href="?status=failed" class="px-3 py-1.5 rounded <?= $filter === 'failed' ? 'bg-blue-600 text-white' : 'text-slate-400' ?>">Failed</a>
  </div>
  <form method="post">
    <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
    <input type="hidden" name="action" value="sync_pending">
    <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white">Sync All Pending Now</button>
  </form>
</div>

<div class="rounded-xl bg-[#0F172A] border border-slate-800 overflow-x-auto mb-6">
  <table class="w-full text-left text-sm">
    <thead class="border-b border-slate-800 text-xs text-slate-400">
      <tr>
        <th class="p-3">Internal / Provider Order</th>
        <th class="p-3">Customer</th>
        <th class="p-3">App No</th>
        <th class="p-3">Service &amp; Price</th>
        <th class="p-3">Status &amp; Provider Result</th>
        <th class="p-3">Refund</th>
        <th class="p-3">Reconcile</th>
      </tr>
    </thead>
    <tbody class="divide-y divide-slate-800/70">
      <?php foreach ($apps as $a): ?>
        <tr>
          <td class="p-3 font-mono text-xs"><?= e($a['internal_order_id']) ?><div class="text-slate-400"><?= e($a['provider_order_id'] ?: 'Missing provider ID') ?></div></td>
          <td class="p-3 text-xs"><?= e($a['full_name']) ?> (<?= e($a['mobile']) ?>)</td>
          <td class="p-3 font-mono"><?= e($a['application_number']) ?></td>
          <td class="p-3 text-xs"><div><?= e($a['service_type']) ?></div><div class="font-mono">INR <?= e($a['customer_price_snapshot']) ?></div></td>
          <td class="p-3 text-xs">
            <div class="font-semibold text-white"><?= e($a['status']) ?></div>
            <?php if (!empty($a['provider_raw_status'])): ?><div class="text-slate-400 font-mono">Provider: <?= e($a['provider_raw_status']) ?></div><?php endif; ?>
            <?php if ($a['status'] === 'SUCCESS' && !empty($a['result_summary'])): ?><div class="text-emerald-300 mt-0.5 max-w-xs"><?= e($a['result_summary']) ?></div><?php endif; ?>
            <?php if (!empty($a['failure_reason'])): ?><div class="text-rose-300 mt-0.5 max-w-xs"><?= e($a['failure_reason']) ?></div><?php endif; ?>
          </td>
          <td class="p-3 text-xs font-mono">
            <div><?= e($a['refund_status']) ?></div>
            <?php if (!empty($a['refund_txn_id'])): ?><div class="text-emerald-400"><?= e($a['refund_txn_id']) ?></div><?php endif; ?>
          </td>
          <td class="p-3">
            <form method="post" class="flex items-center gap-1.5">
              <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
              <input type="hidden" name="action" value="sync_one">
              <input type="hidden" name="application_id" value="<?= (int)$a['id'] ?>">
              <?php if (empty($a['provider_order_id'])): ?>
                <input type="text" name="provider_order_id" required placeholder="Provider order ID" class="w-28 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-white font-mono">
              <?php endif; ?>
              <button type="submit" class="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-white">Retry Sync</button>
            </form>
          </td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>

<div class="rounded-xl bg-[#0F172A] border border-slate-800 overflow-x-auto">
  <div class="px-4 py-3 border-b border-slate-800 text-xs font-semibold text-slate-300">Recent CSC1.TOP API Status Logs (Redacted)</div>
  <table class="w-full text-left text-xs">
    <thead class="border-b border-slate-800 text-slate-400">
      <tr><th class="p-3">Time</th><th class="p-3">Order Ref</th><th class="p-3">HTTP / Error</th><th class="p-3">Redacted Raw Response</th></tr>
    </thead>
    <tbody class="divide-y divide-slate-800/70">
      <?php foreach ($apiLogs as $log): ?>
        <tr>
          <td class="p-3 font-mono text-slate-400 whitespace-nowrap"><?= e($log['created_at']) ?></td>
          <td class="p-3 font-mono text-white whitespace-nowrap"><?= e($log['reference_id'] ?: '-') ?></td>
          <td class="p-3 whitespace-nowrap"><?= e($log['method']) ?> HTTP <?= e((string)($log['http_status'] ?? '-')) ?><?php if (!empty($log['error_message'])): ?><div class="text-rose-300"><?= e($log['error_message']) ?></div><?php endif; ?></td>
          <td class="p-3 font-mono text-slate-300 break-all max-w-lg"><?= e($log['response_redacted'] ?: '(empty)') ?></td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>
</main></body></html>
