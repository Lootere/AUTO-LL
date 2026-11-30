<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    Security::verifyCsrf($_POST['csrf_token'] ?? '');
    db()->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?')->execute([$customerId]);
    header('Location: /notifications/index.php');
    exit;
}

$stmt = db()->prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50');
$stmt->execute([$customerId]);
$notifs = $stmt->fetchAll();

$pageTitle = 'Notifications';
require dirname(__DIR__) . '/includes/layout_top.php';
?>
<div class="space-y-4 max-w-3xl">
  <form method="post" class="flex justify-end">
    <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
    <button type="submit" class="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white">Mark All as Read</button>
  </form>
  <?php foreach ($notifs as $n): ?>
    <div class="rounded-xl bg-[#0F172A] border <?= $n['is_read'] ? 'border-slate-800/60' : 'border-blue-500/40' ?> p-4">
      <div class="flex justify-between text-xs text-slate-400 mb-1">
        <span><?= e($n['type']) ?></span>
        <span><?= e($n['created_at']) ?></span>
      </div>
      <div class="font-semibold text-white text-sm"><?= e($n['title']) ?></div>
      <p class="text-sm text-slate-300 mt-1"><?= e($n['message']) ?></p>
    </div>
  <?php endforeach; ?>
</div>
<?php require dirname(__DIR__) . '/includes/layout_bottom.php'; ?>
