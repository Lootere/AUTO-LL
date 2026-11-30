<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$adminId = Security::requireAdmin();

if ($_SERVER['REQUEST_METHOD'] === 'POST' && !empty($_POST['verify_order'])) {
    Security::verifyCsrf($_POST['csrf_token'] ?? '');
    try {
        PaymentGatewayService::verifyAndCreditOrder((string)$_POST['verify_order']);
    } catch (Throwable $e) {
        // Logged in api_logs
    }
    header('Location: /admin/payments.php');
    exit;
}

$orders = db()->query(
    'SELECT p.*, u.full_name, u.mobile FROM payment_orders p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 100'
)->fetchAll();

$pageTitle = 'Payment Transactions';
require __DIR__ . '/includes/admin_top.php';
?>
<div class="rounded-xl bg-[#0F172A] border border-slate-800 overflow-x-auto">
  <table class="w-full text-left text-sm">
    <thead class="border-b border-slate-800 text-xs text-slate-400">
      <tr><th class="p-3">Merchant / Gateway Order</th><th class="p-3">Customer</th><th class="p-3">Amount</th><th class="p-3">Status</th><th class="p-3">Action</th></tr>
    </thead>
    <tbody class="divide-y divide-slate-800/70">
      <?php foreach ($orders as $o): ?>
        <tr>
          <td class="p-3 font-mono text-xs"><?= e($o['merchant_order_id']) ?><div class="text-slate-500"><?= e($o['gateway_order_id'] ?: '-') ?></div></td>
          <td class="p-3 text-xs"><?= e($o['full_name']) ?> (<?= e($o['mobile']) ?>)</td>
          <td class="p-3 font-mono">INR <?= e($o['amount']) ?></td>
          <td class="p-3"><?= e($o['status']) ?></td>
          <td class="p-3">
            <?php if ($o['wallet_credited'] == 0): ?>
              <form method="post">
                <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
                <input type="hidden" name="verify_order" value="<?= e($o['merchant_order_id']) ?>">
                <button class="px-3 py-1 rounded bg-blue-600 text-xs">Verify Status</button>
              </form>
            <?php else: ?>
              <span class="text-xs text-emerald-400">Credited</span>
            <?php endif; ?>
          </td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>
</main></body></html>
