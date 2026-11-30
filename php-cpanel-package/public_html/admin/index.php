<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$adminId = Security::requireAdmin();

$stats = [
    'total_customers' => (int)db()->query('SELECT COUNT(*) FROM users')->fetchColumn(),
    'active_customers' => (int)db()->query('SELECT COUNT(*) FROM users WHERE status = "ACTIVE"')->fetchColumn(),
    'total_apps' => (int)db()->query('SELECT COUNT(*) FROM applications')->fetchColumn(),
    'pending_apps' => (int)db()->query('SELECT COUNT(*) FROM applications WHERE status IN ("SUBMITTING", "PENDING", "PENDING_REVIEW")')->fetchColumn(),
    'success_apps' => (int)db()->query('SELECT COUNT(*) FROM applications WHERE status = "SUCCESS"')->fetchColumn(),
    'failed_apps' => (int)db()->query('SELECT COUNT(*) FROM applications WHERE status = "FAILED"')->fetchColumn(),
    'total_deposits' => (float)db()->query('SELECT COALESCE(SUM(amount), 0) FROM wallet_transactions WHERE txn_type = "DEPOSIT"')->fetchColumn(),
    'total_revenue' => (float)db()->query('SELECT COALESCE(SUM(customer_price_snapshot), 0) FROM applications WHERE status = "SUCCESS"')->fetchColumn(),
    'total_refunds' => (float)db()->query('SELECT COALESCE(SUM(amount), 0) FROM refunds')->fetchColumn(),
    'today_apps' => (int)db()->query('SELECT COUNT(*) FROM applications WHERE DATE(created_at) = CURDATE()')->fetchColumn(),
];

$providerBalance = null;
$providerBalanceErr = '';
$llCfg = LlApiService::getConfig();
if ($llCfg['api_key'] !== '' && !str_starts_with($llCfg['api_key'], 'REPLACE_')) {
    try {
        $balRes = LlApiService::checkBalance();
        $providerBalance = $balRes['balance'] !== null ? (string)$balRes['balance'] : 'N/A';
    } catch (Throwable $e) {
        $providerBalanceErr = $e->getMessage();
    }
} else {
    $providerBalanceErr = 'Configure LL API Key in Settings to view live CSC1.TOP balance.';
}

$pageTitle = 'Admin Dashboard';
require __DIR__ . '/includes/admin_top.php';
?>
<div class="rounded-xl bg-[#0F172A] border border-blue-500/30 p-4 mb-5 flex flex-wrap items-center justify-between gap-3">
  <div>
    <div class="text-xs text-slate-400">CSC1.TOP Provider Wallet Balance (GET /balance.php)</div>
    <div class="text-xl font-bold font-mono mt-0.5 text-white">
      <?= $providerBalance !== null ? 'INR ' . e($providerBalance) : 'Not Configured' ?>
    </div>
    <?php if ($providerBalanceErr): ?>
      <div class="text-xs text-amber-300 mt-1"><?= e($providerBalanceErr) ?></div>
    <?php endif; ?>
  </div>
  <a href="/admin/index.php" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white">Refresh Balance</a>
</div>
<div class="grid grid-cols-2 md:grid-cols-5 gap-4">
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4"><div class="text-xs text-slate-400">Total Customers</div><div class="text-2xl font-bold font-mono mt-1"><?= $stats['total_customers'] ?></div></div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4"><div class="text-xs text-slate-400">Active Customers</div><div class="text-2xl font-bold font-mono mt-1 text-emerald-400"><?= $stats['active_customers'] ?></div></div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4"><div class="text-xs text-slate-400">Total Applications</div><div class="text-2xl font-bold font-mono mt-1"><?= $stats['total_apps'] ?></div></div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4"><div class="text-xs text-slate-400">Pending Apps</div><div class="text-2xl font-bold font-mono mt-1 text-amber-400"><?= $stats['pending_apps'] ?></div></div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4"><div class="text-xs text-slate-400">Today's Apps</div><div class="text-2xl font-bold font-mono mt-1 text-blue-400"><?= $stats['today_apps'] ?></div></div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4"><div class="text-xs text-slate-400">Successful Apps</div><div class="text-2xl font-bold font-mono mt-1 text-emerald-400"><?= $stats['success_apps'] ?></div></div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4"><div class="text-xs text-slate-400">Failed Apps</div><div class="text-2xl font-bold font-mono mt-1 text-rose-400"><?= $stats['failed_apps'] ?></div></div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4"><div class="text-xs text-slate-400">Wallet Deposits</div><div class="text-xl font-bold font-mono mt-1">INR <?= number_format($stats['total_deposits'], 2) ?></div></div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4"><div class="text-xs text-slate-400">Service Revenue</div><div class="text-xl font-bold font-mono mt-1 text-blue-300">INR <?= number_format($stats['total_revenue'], 2) ?></div></div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-4"><div class="text-xs text-slate-400">Total Refunds</div><div class="text-xl font-bold font-mono mt-1 text-amber-300">INR <?= number_format($stats['total_refunds'], 2) ?></div></div>
</div>
</main></body></html>
