<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$adminId = Security::requireAdmin();

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    Security::verifyCsrf($_POST['csrf_token'] ?? '');
    $cid = (int)($_POST['complaint_id'] ?? 0);
    $status = (string)($_POST['status'] ?? 'IN_PROGRESS');
    $reply = trim((string)($_POST['reply'] ?? ''));

    db()->prepare('UPDATE complaints SET status = ? WHERE id = ?')->execute([$status, $cid]);
    if ($reply !== '') {
        db()->prepare('INSERT INTO complaint_replies (complaint_id, sender_type, sender_id, message) VALUES (?, "ADMIN", ?, ?)')
            ->execute([$cid, $adminId, $reply]);
        $uid = (int)db()->query("SELECT user_id FROM complaints WHERE id = $cid")->fetchColumn();
        if ($uid > 0) {
            NotificationService::send($uid, 'COMPLAINT_REPLY', 'Complaint Updated', "Status: $status. $reply", (string)$cid);
        }
    }
    AuditService::log('ADMIN', $adminId, 'COMPLAINT_UPDATED', 'COMPLAINT', (string)$cid, "Status $status");
    header('Location: /admin/complaints.php');
    exit;
}

$complaints = db()->query('SELECT c.*, u.full_name, u.mobile FROM complaints c JOIN users u ON u.id = c.user_id ORDER BY c.id DESC')->fetchAll();
$pageTitle = 'Complaints Management';
require __DIR__ . '/includes/admin_top.php';
?>
<div class="space-y-4">
  <?php foreach ($complaints as $c): ?>
    <form method="post" class="rounded-xl bg-[#0F172A] border border-slate-800 p-5 space-y-3">
      <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
      <input type="hidden" name="complaint_id" value="<?= (int)$c['id'] ?>">
      <div class="flex justify-between">
        <div class="font-semibold text-white"><?= e($c['subject']) ?> (<?= e($c['complaint_code']) ?>)</div>
        <div class="text-xs text-slate-400"><?= e($c['full_name']) ?> · <?= e($c['mobile']) ?></div>
      </div>
      <p class="text-sm text-slate-300"><?= e($c['description']) ?></p>
      <div class="flex flex-wrap gap-3">
        <select name="status" class="rounded bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs">
          <?php foreach (['OPEN', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'] as $st): ?>
            <option value="<?= $st ?>" <?= $c['status'] === $st ? 'selected' : '' ?>><?= $st ?></option>
          <?php endforeach; ?>
        </select>
        <input type="text" name="reply" placeholder="Admin reply..." class="flex-1 min-w-[200px] rounded bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs">
        <button class="px-4 py-1.5 rounded bg-blue-600 text-xs font-semibold">Update</button>
      </div>
    </form>
  <?php endforeach; ?>
</div>
</main></body></html>
