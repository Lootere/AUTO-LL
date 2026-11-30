<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$adminId = Security::requireAdmin();

$msg = '';
$err = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        Security::verifyCsrf($_POST['csrf_token'] ?? '');
        $userId = (int)($_POST['user_id'] ?? 0);
        $direction = ($_POST['direction'] ?? 'CREDIT') === 'DEBIT' ? 'DEBIT' : 'CREDIT';
        $amount = round((float)($_POST['amount'] ?? 0), 2);
        $reason = trim((string)($_POST['reason'] ?? ''));

        if (strlen($reason) < 5) {
            throw new RuntimeException('Mandatory audit reason (min 5 characters) is required.');
        }

        $txnType = $direction === 'CREDIT' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT';
        $idem = 'admin_' . $adminId . '_' . bin2hex(random_bytes(8));
        $txn = WalletService::applyLedgerEntry($userId, $txnType, $direction, $amount, $idem, 'Admin Adjustment: ' . $reason, 'ADMIN', (string)$adminId, $adminId);
        AuditService::log('ADMIN', $adminId, 'ADMIN_WALLET_' . $direction, 'USER', (string)$userId, $reason, ['amount' => $amount, 'txn_ref' => $txn['txn_ref']]);
        NotificationService::send($userId, $direction === 'CREDIT' ? 'WALLET_CREDITED' : 'WALLET_DEBITED', 'Wallet Updated by Admin', "INR $amount $direction: $reason", $txn['txn_ref']);
        $msg = 'Wallet updated (' . $txn['txn_ref'] . ').';
    } catch (Throwable $e) {
        $err = $e->getMessage();
    }
}

$selectedUserId = (int)($_GET['user_id'] ?? $_POST['user_id'] ?? 0);
$users = db()->query('SELECT u.id, u.full_name, u.mobile, w.balance FROM users u JOIN wallets w ON w.user_id = u.id ORDER BY u.full_name ASC')->fetchAll();
$recentTransfers = db()->query(
    'SELECT wt.txn_ref, wt.user_id, wt.txn_type, wt.direction, wt.amount, wt.balance_after, wt.description, wt.created_at, u.full_name
     FROM wallet_transactions wt JOIN users u ON u.id = wt.user_id
     WHERE wt.txn_type IN ("ADMIN_CREDIT", "ADMIN_DEBIT")
     ORDER BY wt.id DESC LIMIT 15'
)->fetchAll();

$pageTitle = 'Transfer Balance to User';
require __DIR__ . '/includes/admin_top.php';
?>
<div class="max-w-xl rounded-xl bg-[#0F172A] border border-slate-800 p-6 space-y-4">
  <h2 class="text-base font-semibold text-white">Transfer Balance to Customer Wallet</h2>
  <?php if ($msg): ?><div class="p-3 rounded bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300"><?= e($msg) ?></div><?php endif; ?>
  <?php if ($err): ?><div class="p-3 rounded bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"><?= e($err) ?></div><?php endif; ?>
  <form method="post" class="space-y-3">
    <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
    <select name="user_id" required class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
      <?php foreach ($users as $u): ?>
        <option value="<?= (int)$u['id'] ?>" <?= (int)$u['id'] === $selectedUserId ? 'selected' : '' ?>><?= e($u['full_name']) ?> (<?= e($u['mobile']) ?>) — INR <?= e($u['balance']) ?></option>
      <?php endforeach; ?>
    </select>
    <div class="grid grid-cols-2 gap-3">
      <select name="direction" class="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
        <option value="CREDIT">Transfer / Add Balance (+)</option>
        <option value="DEBIT">Deduct Balance (-)</option>
      </select>
      <input type="number" name="amount" min="1" step="0.01" required placeholder="Amount (INR)" class="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white font-mono">
    </div>
    <input type="text" name="reason" required minlength="5" value="Admin balance transfer" placeholder="Transfer note / reason" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
    <button type="submit" class="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white">Transfer Balance Now</button>
  </form>
</div>

<div class="rounded-xl bg-[#0F172A] border border-slate-800 overflow-x-auto">
  <div class="p-4 border-b border-slate-800 text-xs font-semibold text-slate-300">Recent Admin Balance Transfers</div>
  <table class="w-full text-left text-xs">
    <thead class="border-b border-slate-800 text-slate-400">
      <tr><th class="p-3">Ref</th><th class="p-3">Customer</th><th class="p-3">Type</th><th class="p-3 text-right">Amount</th><th class="p-3 text-right">New Balance</th><th class="p-3">Note</th></tr>
    </thead>
    <tbody class="divide-y divide-slate-800/70">
      <?php foreach ($recentTransfers as $t): ?>
        <tr>
          <td class="p-3 font-mono text-white"><?= e($t['txn_ref']) ?></td>
          <td class="p-3"><?= e($t['full_name']) ?></td>
          <td class="p-3 font-mono"><?= e($t['txn_type']) ?></td>
          <td class="p-3 text-right font-mono"><?= $t['direction'] === 'CREDIT' ? '+' : '-' ?>INR <?= e($t['amount']) ?></td>
          <td class="p-3 text-right font-mono">INR <?= e($t['balance_after']) ?></td>
          <td class="p-3 text-slate-300"><?= e($t['description']) ?></td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>
</main></body></html>
