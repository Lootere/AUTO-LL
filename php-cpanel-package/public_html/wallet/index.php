<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        Security::verifyCsrf($_POST['csrf_token'] ?? '');
        $amount = round((float)($_POST['amount'] ?? 0), 2);
        if ($amount < 10 || $amount > 50000) {
            throw new RuntimeException('Deposit amount must be between INR 10 and INR 50,000.');
        }

        $uStmt = db()->prepare('SELECT mobile FROM users WHERE id = ? LIMIT 1');
        $uStmt->execute([$customerId]);
        $mobile = (string)$uStmt->fetchColumn();

        global $CONFIG;
        $redirectUrl = rtrim($CONFIG['app']['base_url'], '/') . '/payment-return.php';
        $order = PaymentGatewayService::createOrder($customerId, $mobile, $amount, $redirectUrl);
        header('Location: ' . $order['payment_url']);
        exit;
    } catch (Throwable $e) {
        $error = $e->getMessage();
    }
}

$ordersStmt = db()->prepare('SELECT * FROM payment_orders WHERE user_id = ? ORDER BY id DESC LIMIT 15');
$ordersStmt->execute([$customerId]);
$orders = $ordersStmt->fetchAll();

$pageTitle = 'Wallet';
require dirname(__DIR__) . '/includes/layout_top.php';
?>
<div class="space-y-6">
  <div class="grid lg:grid-cols-2 gap-6">
    <div class="rounded-2xl bg-gradient-to-br from-[#0F2347] via-[#1D4ED8] to-[#0B1936] border border-blue-400/30 p-6">
      <div class="text-xs text-blue-200">Available Wallet Balance</div>
      <div class="mt-2 text-3xl font-bold font-mono text-white">INR <?= e(WalletService::getBalance($customerId)) ?></div>
      <p class="mt-2 text-xs text-blue-100/80">Protected by row-level transaction locking</p>
    </div>
    <div class="rounded-2xl bg-[#0F172A] border border-slate-800 p-6">
      <h3 class="text-sm font-semibold text-white mb-3">Add Money via UPI</h3>
      <?php if ($error): ?><div class="mb-3 rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300"><?= e($error) ?></div><?php endif; ?>
      <form method="post" class="space-y-3">
        <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
        <input type="number" name="amount" min="10" max="50000" step="1" value="100" required class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white font-mono">
        <button type="submit" class="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white">Proceed to UPI Payment</button>
      </form>
    </div>
  </div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 overflow-x-auto">
    <table class="w-full text-left text-sm">
      <thead class="border-b border-slate-800 text-xs text-slate-400">
        <tr><th class="p-3.5">Merchant Order ID</th><th class="p-3.5">Gateway Order ID</th><th class="p-3.5">Amount</th><th class="p-3.5">Status</th><th class="p-3.5">Created</th></tr>
      </thead>
      <tbody class="divide-y divide-slate-800/70">
        <?php foreach ($orders as $o): ?>
          <tr>
            <td class="p-3.5 font-mono text-xs"><?= e($o['merchant_order_id']) ?></td>
            <td class="p-3.5 font-mono text-xs text-slate-400"><?= e($o['gateway_order_id'] ?: '-') ?></td>
            <td class="p-3.5 font-mono">INR <?= e($o['amount']) ?></td>
            <td class="p-3.5"><?= e($o['status']) ?></td>
            <td class="p-3.5 text-xs text-slate-400"><?= e($o['created_at']) ?></td>
          </tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>
</div>
<?php require dirname(__DIR__) . '/includes/layout_bottom.php'; ?>
