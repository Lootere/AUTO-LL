<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$filter = $_GET['filter'] ?? 'all';
$where = match ($filter) {
    'credit' => 'direction = "CREDIT"',
    'debit' => 'direction = "DEBIT"',
    'refund' => 'txn_type = "AUTO_REFUND"',
    default => '1=1',
};

$stmt = db()->prepare("SELECT * FROM wallet_transactions WHERE user_id = ? AND $where ORDER BY id DESC LIMIT 100");
$stmt->execute([$customerId]);
$txns = $stmt->fetchAll();

$pageTitle = 'Transaction History';
require dirname(__DIR__) . '/includes/layout_top.php';
?>
<div class="space-y-5">
  <div class="flex gap-2">
    <a href="?filter=all" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold <?= $filter === 'all' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300' ?>">All</a>
    <a href="?filter=credit" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold <?= $filter === 'credit' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300' ?>">Credits</a>
    <a href="?filter=debit" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold <?= $filter === 'debit' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300' ?>">Debits</a>
    <a href="?filter=refund" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold <?= $filter === 'refund' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300' ?>">Refunds</a>
  </div>
  <div class="rounded-xl bg-[#0F172A] border border-slate-800 overflow-x-auto">
    <table class="w-full text-left text-sm">
      <thead class="border-b border-slate-800 text-xs text-slate-400">
        <tr><th class="p-3.5">Ref</th><th class="p-3.5">Type</th><th class="p-3.5">Description</th><th class="p-3.5">Amount</th><th class="p-3.5">Balance After</th><th class="p-3.5">Date</th></tr>
      </thead>
      <tbody class="divide-y divide-slate-800/70">
        <?php foreach ($txns as $t): ?>
          <tr>
            <td class="p-3.5 font-mono text-xs"><?= e($t['txn_ref']) ?></td>
            <td class="p-3.5 text-xs"><?= e($t['txn_type']) ?></td>
            <td class="p-3.5"><?= e($t['description']) ?></td>
            <td class="p-3.5 font-mono <?= $t['direction'] === 'CREDIT' ? 'text-emerald-400' : 'text-rose-400' ?>"><?= $t['direction'] === 'CREDIT' ? '+' : '-' ?>INR <?= e($t['amount']) ?></td>
            <td class="p-3.5 font-mono">INR <?= e($t['balance_after']) ?></td>
            <td class="p-3.5 text-xs text-slate-400"><?= e($t['created_at']) ?></td>
          </tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>
</div>
<?php require dirname(__DIR__) . '/includes/layout_bottom.php'; ?>
