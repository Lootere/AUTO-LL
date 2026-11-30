<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$adminId = Security::requireAdmin();

$msg = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    Security::verifyCsrf($_POST['csrf_token'] ?? '');
    $targetUser = (string)($_POST['user_id'] ?? 'ALL');
    $title = trim((string)($_POST['title'] ?? ''));
    $body = trim((string)($_POST['message'] ?? ''));

    if ($title !== '' && $body !== '') {
        if ($targetUser === 'ALL') {
            $ids = db()->query('SELECT id FROM users WHERE status = "ACTIVE"')->fetchAll(PDO::FETCH_COLUMN);
            foreach ($ids as $uid) {
                NotificationService::send((int)$uid, 'ADMIN_BROADCAST', $title, $body);
            }
        } else {
            NotificationService::send((int)$targetUser, 'ADMIN_BROADCAST', $title, $body);
        }
        AuditService::log('ADMIN', $adminId, 'NOTIFICATION_SENT', 'USER', $targetUser, $title);
        $msg = 'Notification dispatched.';
    }
}

$users = db()->query('SELECT id, full_name, mobile FROM users ORDER BY full_name ASC')->fetchAll();
$pageTitle = 'Send Notifications';
require __DIR__ . '/includes/admin_top.php';
?>
<div class="max-w-xl rounded-xl bg-[#0F172A] border border-slate-800 p-6 space-y-4">
  <?php if ($msg): ?><div class="p-3 rounded bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300"><?= e($msg) ?></div><?php endif; ?>
  <form method="post" class="space-y-3">
    <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
    <select name="user_id" class="w-full rounded bg-slate-900 border border-slate-700 px-3 py-2 text-sm">
      <option value="ALL">All Active Customers</option>
      <?php foreach ($users as $u): ?><option value="<?= (int)$u['id'] ?>"><?= e($u['full_name']) ?> (<?= e($u['mobile']) ?>)</option><?php endforeach; ?>
    </select>
    <input type="text" name="title" required placeholder="Notification Title" class="w-full rounded bg-slate-900 border border-slate-700 px-3 py-2 text-sm">
    <textarea name="message" required rows="4" placeholder="Message" class="w-full rounded bg-slate-900 border border-slate-700 px-3 py-2 text-sm"></textarea>
    <button class="px-5 py-2 rounded bg-blue-600 text-sm font-semibold">Send Notification</button>
  </form>
</div>
</main></body></html>
