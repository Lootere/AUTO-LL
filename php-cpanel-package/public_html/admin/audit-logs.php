<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$adminId = Security::requireAdmin();

$logs = db()->query('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 150')->fetchAll();
$pageTitle = 'Admin Audit Logs';
require __DIR__ . '/includes/admin_top.php';
?>
<div class="rounded-xl bg-[#0F172A] border border-slate-800 overflow-x-auto">
  <table class="w-full text-left text-xs">
    <thead class="border-b border-slate-800 text-slate-400">
      <tr><th class="p-3">Time</th><th class="p-3">Actor</th><th class="p-3">Action</th><th class="p-3">Target</th><th class="p-3">Reason</th><th class="p-3">IP</th></tr>
    </thead>
    <tbody class="divide-y divide-slate-800/70">
      <?php foreach ($logs as $l): ?>
        <tr>
          <td class="p-3 font-mono text-slate-400"><?= e($l['created_at']) ?></td>
          <td class="p-3"><?= e($l['actor_type']) ?> #<?= e((string)$l['actor_id']) ?></td>
          <td class="p-3 font-mono text-blue-300"><?= e($l['action']) ?></td>
          <td class="p-3 font-mono"><?= e($l['target_type']) ?> <?= e($l['target_id']) ?></td>
          <td class="p-3"><?= e($l['reason'] ?: '-') ?></td>
          <td class="p-3 font-mono text-slate-400"><?= e($l['ip_address']) ?></td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>
</main></body></html>
