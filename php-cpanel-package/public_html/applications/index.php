<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$tab = $_GET['tab'] ?? 'pending';
$statusClause = match ($tab) {
    'success' => 'status = "SUCCESS"',
    'failed' => 'status = "FAILED"',
    default => 'status IN ("SUBMITTING", "PENDING", "PENDING_REVIEW")',
};

$stmt = db()->prepare("SELECT * FROM applications WHERE user_id = ? AND $statusClause ORDER BY id DESC");
$stmt->execute([$customerId]);
$apps = $stmt->fetchAll();

$pageTitle = 'My Applications';
require dirname(__DIR__) . '/includes/layout_top.php';
?>
<div class="space-y-5">
  <div class="flex items-center justify-between flex-wrap gap-3">
    <div class="flex gap-2 bg-[#0F172A] p-1 rounded-lg border border-slate-800">
      <a href="?tab=pending" class="px-4 py-1.5 rounded-md text-xs font-semibold <?= $tab === 'pending' ? 'bg-blue-600 text-white' : 'text-slate-400' ?>">Pending</a>
      <a href="?tab=success" class="px-4 py-1.5 rounded-md text-xs font-semibold <?= $tab === 'success' ? 'bg-blue-600 text-white' : 'text-slate-400' ?>">Success</a>
      <a href="?tab=failed" class="px-4 py-1.5 rounded-md text-xs font-semibold <?= $tab === 'failed' ? 'bg-blue-600 text-white' : 'text-slate-400' ?>">Failed</a>
    </div>
    <?php if ($tab === 'pending'): ?>
      <button type="button" onclick="pollPendingApplications()" class="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white">Refresh Status</button>
    <?php endif; ?>
  </div>

  <div class="rounded-xl bg-[#0F172A] border border-slate-800 overflow-x-auto">
    <table class="w-full text-left text-sm">
      <thead class="border-b border-slate-800 text-xs text-slate-400">
        <tr>
          <th class="p-3.5">Application No</th>
          <th class="p-3.5">Order IDs</th>
          <th class="p-3.5">Service</th>
          <th class="p-3.5">Amount</th>
          <th class="p-3.5">Status</th>
          <th class="p-3.5">Details / Action</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-800/70">
        <?php foreach ($apps as $a): ?>
          <tr>
            <td class="p-3.5 font-mono text-white"><?= e($a['application_number']) ?></td>
            <td class="p-3.5 font-mono text-xs text-slate-300">
              <div><?= e($a['internal_order_id']) ?></div>
              <div class="text-slate-500"><?= e($a['provider_order_id'] ?: 'Awaiting provider ID') ?></div>
            </td>
            <td class="p-3.5"><?= e($a['service_type']) ?></td>
            <td class="p-3.5 font-mono">INR <?= e($a['customer_price_snapshot']) ?></td>
            <td class="p-3.5">
              <div><?= e($a['status']) ?></div>
              <?php if (!empty($a['provider_raw_status'])): ?>
                <div class="text-[11px] font-mono text-slate-400 mt-0.5">Provider: <?= e($a['provider_raw_status']) ?></div>
              <?php endif; ?>
            </td>
            <td class="p-3.5 text-xs">
              <?php if ($tab === 'success'): ?>
                <div class="text-emerald-300 font-medium mb-1.5"><?= e($a['result_summary'] ?: ($a['provider_raw_status'] ?: 'Completed')) ?></div>
                <button type="button" onclick="openPhpResultModal(<?= (int)$a['id'] ?>)" class="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold mr-2">View Result</button>
                <a href="/applications/screenshot.php?id=<?= (int)$a['id'] ?>&download=1" class="text-emerald-400 hover:underline">Download PNG</a>
              <?php elseif ($tab === 'failed'): ?>
                <div>Reason: <?= e($a['failure_reason'] ?: 'Provider failure') ?></div>
                <div class="text-emerald-400 font-mono mb-1">Refund: <?= e($a['refund_status']) ?> (<?= e($a['refund_txn_id'] ?: '-') ?>)</div>
                <button type="button" onclick="openPhpResultModal(<?= (int)$a['id'] ?>)" class="text-blue-400 hover:underline">API Details</button>
              <?php else: ?>
                <?php if (!empty($a['result_summary'])): ?>
                  <div class="text-sky-300 mb-0.5"><?= e($a['result_summary']) ?></div>
                <?php endif; ?>
                <?php if (!empty($a['failure_reason'])): ?>
                  <div class="text-amber-300 mb-0.5"><?= e($a['failure_reason']) ?></div>
                <?php endif; ?>
                <div class="text-slate-400">Updated: <?= e($a['last_synced_at'] ?: $a['created_at']) ?></div>
              <?php endif; ?>
            </td>
          </tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>
</div>

<div id="php-result-modal" class="hidden fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="API Result & Screenshot">
  <div class="rounded-2xl bg-[#0F172A] border border-slate-700 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
    <div class="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
      <div>
        <h3 id="php-res-title" class="text-base font-bold text-white">API Result</h3>
        <p id="php-res-sub" class="text-xs font-mono text-slate-400"></p>
      </div>
      <div class="flex items-center gap-2">
        <button type="button" id="php-res-refresh" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white">Fetch Live Result</button>
        <button type="button" onclick="closePhpResultModal()" class="px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300">Close</button>
      </div>
    </div>
    <div id="php-res-summary" class="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200"></div>
    <div id="php-res-fields" class="rounded-xl border border-slate-800 divide-y divide-slate-800/80 bg-slate-900/60 text-xs"></div>
    <div id="php-res-screenshot-wrap" class="hidden space-y-2">
      <div class="flex items-center justify-between">
        <span class="text-xs font-semibold text-slate-300">Result Screenshot</span>
        <a id="php-res-download" href="#" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-xs font-semibold text-white">Download PNG</a>
      </div>
      <img id="php-res-img" src="" alt="CSC1.TOP Result Screenshot" class="w-full rounded-xl border border-slate-700 hidden">
      <div id="php-res-img-err" class="hidden rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-200"></div>
    </div>
  </div>
</div>
<?php require dirname(__DIR__) . '/includes/layout_bottom.php'; ?>
