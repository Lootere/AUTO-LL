<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$adminId = Security::requireAdmin();

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    Security::verifyCsrf($_POST['csrf_token'] ?? '');
    $rid = (int)($_POST['refund_id'] ?? 0);
    $pStatus = (string)($_POST['provider_refund_status'] ?? 'PENDING_CHECK');
    db()->prepare('UPDATE refunds SET provider_refund_status = ? WHERE id = ?')->execute([$pStatus, $rid]);
    AuditService::log('ADMIN', $adminId, 'PROVIDER_REFUND_RECONCILED', 'REFUND', (string)$rid, "Marked $pStatus");
    header('Location: /admin/refunds.php');
    exit;
}

$refunds = db()->query(
    'SELECT r.*, a.internal_order_id, u.full_name, u.mobile
     FROM refunds r JOIN applications a ON a.id = r.application_id JOIN users u ON u.id = r.user_id ORDER BY r.id DESC LIMIT 100'
)->fetchAll();

$pageTitle = 'Refund Management';
require __DIR__ . '/includes/admin_top.php';
?>
<div class="rounded-xl bg-[#0F172A] border border-slate-800 overflow-x-auto">
  <table class="w-full text-left text-sm">
    <thead class="border-b border-slate-800 text-xs text-slate-400">
      <tr><th class="p-3">Refund Txn</th><th class="p-3">Order</th><th class="p-3">Customer</th><th class="p-3">Amount</th><th class="p-3">Provider Reconciliation</th></tr>
    </thead>
    <tbody class="divide-y divide-slate-800/70">
      <?php foreach ($refunds as $r): ?>
        <tr>
          <td class="p-3 font-mono text-xs"><?= e($r['refund_txn_ref']) ?></td>
          <td class="p-3 font-mono text-xs"><?= e($r['internal_order_id']) ?></td>
          <td class="p-3 text-xs"><?= e($r['full_name']) ?></td>
          <td class="p-3 font-mono text-emerald-400">INR <?= e($r['amount']) ?></td>
          <td class="p-3">
            <form method="post" class="flex gap-2">
              <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
              <input type="hidden" name="refund_id" value="<?= (int)$r['id'] ?>">
              <select name="provider_refund_status" class="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs">
                <option value="PENDING_CHECK" <?= $r['provider_refund_status'] === 'PENDING_CHECK' ? 'selected' : '' ?>>PENDING_CHECK</option>
                <option value="CONFIRMED_BY_PROVIDER" <?= $r['provider_refund_status'] === 'CONFIRMED_BY_PROVIDER' ? 'selected' : '' ?>>CONFIRMED_BY_PROVIDER</option>
                <option value="MISMATCH" <?= $r['provider_refund_status'] === 'MISMATCH' ? 'selected' : '' ?>>MISMATCH</option>
              </select>
              <button class="px-2.5 py-1 rounded bg-slate-800 text-xs">Save</button>
            </form>
          </td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>
</main></body></html>
