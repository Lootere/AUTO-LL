<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$adminId = Security::requireAdmin();

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    Security::verifyCsrf($_POST['csrf_token'] ?? '');
    $uid = (int)($_POST['user_id'] ?? 0);
    $newStatus = ($_POST['new_status'] ?? '') === 'BLOCKED' ? 'BLOCKED' : 'ACTIVE';
    db()->prepare('UPDATE users SET status = ? WHERE id = ?')->execute([$newStatus, $uid]);
    AuditService::log('ADMIN', $adminId, 'USER_STATUS_CHANGED', 'USER', (string)$uid, "Changed to $newStatus");
    header('Location: /admin/users.php');
    exit;
}

$users = db()->query(
    'SELECT u.id, u.full_name, u.mobile, u.email, u.status, u.created_at, COALESCE(w.balance, 0) AS balance
     FROM users u LEFT JOIN wallets w ON w.user_id = u.id ORDER BY u.id DESC'
)->fetchAll();

$pageTitle = 'All Users';
require __DIR__ . '/includes/admin_top.php';
?>
<div class="rounded-xl bg-[#0F172A] border border-slate-800 overflow-x-auto">
  <table class="w-full text-left text-sm">
    <thead class="border-b border-slate-800 text-xs text-slate-400">
      <tr><th class="p-3">ID</th><th class="p-3">Name</th><th class="p-3">Mobile</th><th class="p-3">Wallet</th><th class="p-3">Status</th><th class="p-3">Action</th></tr>
    </thead>
    <tbody class="divide-y divide-slate-800/70">
      <?php foreach ($users as $u): ?>
        <tr>
          <td class="p-3 font-mono">#<?= (int)$u['id'] ?></td>
          <td class="p-3"><?= e($u['full_name']) ?></td>
          <td class="p-3 font-mono"><?= e($u['mobile']) ?></td>
          <td class="p-3 font-mono">INR <?= e($u['balance']) ?></td>
          <td class="p-3"><?= e($u['status']) ?></td>
          <td class="p-3">
            <div class="flex flex-wrap items-center gap-2">
              <a href="/admin/wallet.php?user_id=<?= (int)$u['id'] ?>" class="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white">Transfer Balance</a>
              <form method="post" class="inline">
                <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
                <input type="hidden" name="user_id" value="<?= (int)$u['id'] ?>">
                <input type="hidden" name="new_status" value="<?= $u['status'] === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE' ?>">
                <button class="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs"><?= $u['status'] === 'ACTIVE' ? 'Block' : 'Unblock' ?></button>
              </form>
            </div>
          </td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>
</main></body></html>
