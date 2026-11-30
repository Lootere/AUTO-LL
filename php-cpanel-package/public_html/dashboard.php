<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$uStmt = db()->prepare('SELECT full_name, mobile FROM users WHERE id = ?');
$uStmt->execute([$customerId]);
$user = $uStmt->fetch();

$statsStmt = db()->prepare(
    'SELECT COUNT(*) AS total,
            SUM(status IN ("SUBMITTING", "PENDING", "PENDING_REVIEW")) AS pending_cnt,
            SUM(status = "SUCCESS") AS success_cnt,
            SUM(status = "FAILED") AS failed_cnt
     FROM applications WHERE user_id = ?'
);
$statsStmt->execute([$customerId]);
$stats = $statsStmt->fetch();

$txnsStmt = db()->prepare('SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 5');
$txnsStmt->execute([$customerId]);
$recentTxns = $txnsStmt->fetchAll();

$notifStmt = db()->prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 5');
$notifStmt->execute([$customerId]);
$recentNotifs = $notifStmt->fetchAll();

$pageTitle = 'Customer Dashboard';
require __DIR__ . '/includes/layout_top.php';
?>
<div class="space-y-6">
  <div class="rounded-2xl bg-gradient-to-br from-[#0F2347] via-[#1D4ED8] to-[#0B1936] border border-blue-400/30 p-6 shadow-2xl">
    <p class="text-xs text-blue-200">Welcome back, <?= e($user['full_name']) ?></p>
    <div class="mt-2 text-3xl font-bold font-mono text-white">INR <?= e(WalletService::getBalance($customerId)) ?></div>
    <p class="mt-1 text-xs text-blue-100/80">Registered Mobile: <?= e($user['mobile']) ?></p>
  </div>

  <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
    <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4">
      <div class="text-xs text-slate-400">Total Applications</div>
      <div class="mt-1 text-2xl font-bold font-mono text-white"><?= (int)($stats['total'] ?? 0) ?></div>
    </div>
    <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4">
      <div class="text-xs text-slate-400">Pending</div>
      <div class="mt-1 text-2xl font-bold font-mono text-amber-400"><?= (int)($stats['pending_cnt'] ?? 0) ?></div>
    </div>
    <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4">
      <div class="text-xs text-slate-400">Successful</div>
      <div class="mt-1 text-2xl font-bold font-mono text-emerald-400"><?= (int)($stats['success_cnt'] ?? 0) ?></div>
    </div>
    <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4">
      <div class="text-xs text-slate-400">Failed</div>
      <div class="mt-1 text-2xl font-bold font-mono text-rose-400"><?= (int)($stats['failed_cnt'] ?? 0) ?></div>
    </div>
  </div>

  <div class="grid lg:grid-cols-2 gap-6">
    <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-5">
      <h3 class="text-sm font-semibold text-white mb-4">Recent Transactions</h3>
      <div class="space-y-3 text-sm">
        <?php foreach ($recentTxns as $t): ?>
          <div class="flex items-center justify-between border-b border-slate-800/80 pb-2">
            <div>
              <div class="text-slate-200"><?= e($t['description']) ?></div>
              <div class="text-xs text-slate-500 font-mono"><?= e($t['txn_ref']) ?></div>
            </div>
            <div class="font-mono <?= $t['direction'] === 'CREDIT' ? 'text-emerald-400' : 'text-rose-400' ?>">
              <?= $t['direction'] === 'CREDIT' ? '+' : '-' ?>INR <?= e($t['amount']) ?>
            </div>
          </div>
        <?php endforeach; ?>
      </div>
    </div>
    <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-5">
      <h3 class="text-sm font-semibold text-white mb-4">Recent Notifications</h3>
      <div class="space-y-3 text-sm">
        <?php foreach ($recentNotifs as $n): ?>
          <div class="border-b border-slate-800/80 pb-2">
            <div class="text-slate-200 font-medium"><?= e($n['title']) ?></div>
            <div class="text-xs text-slate-400"><?= e($n['message']) ?></div>
          </div>
        <?php endforeach; ?>
      </div>
    </div>
  </div>
</div>
<?php require __DIR__ . '/includes/layout_bottom.php'; ?>
