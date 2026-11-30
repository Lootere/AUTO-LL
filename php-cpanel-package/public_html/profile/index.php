<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$msg = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    Security::verifyCsrf($_POST['csrf_token'] ?? '');
    $fullName = trim((string)($_POST['full_name'] ?? ''));
    $email = trim((string)($_POST['email'] ?? ''));
    if (strlen($fullName) >= 2) {
        db()->prepare('UPDATE users SET full_name = ?, email = ? WHERE id = ?')
            ->execute([$fullName, $email !== '' ? $email : null, $customerId]);
        $msg = 'Profile updated.';
    }
}

$stmt = db()->prepare('SELECT full_name, mobile, email, created_at FROM users WHERE id = ?');
$stmt->execute([$customerId]);
$user = $stmt->fetch();

$pageTitle = 'Profile';
require dirname(__DIR__) . '/includes/layout_top.php';
?>
<div class="max-w-xl rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-4">
  <?php if ($msg): ?><div class="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300"><?= e($msg) ?></div><?php endif; ?>
  <form method="post" class="space-y-4">
    <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
    <div>
      <label class="block text-xs text-slate-400 mb-1">Full Name</label>
      <input type="text" name="full_name" value="<?= e($user['full_name']) ?>" required class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
    </div>
    <div>
      <label class="block text-xs text-slate-400 mb-1">Mobile Number</label>
      <input type="text" value="<?= e($user['mobile']) ?>" disabled class="w-full rounded-lg bg-slate-900/50 border border-slate-800 px-3 py-2 text-sm text-slate-400 font-mono">
    </div>
    <div>
      <label class="block text-xs text-slate-400 mb-1">Email</label>
      <input type="email" name="email" value="<?= e($user['email']) ?>" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
    </div>
    <button type="submit" class="px-5 py-2.5 rounded-lg bg-blue-600 text-sm font-semibold text-white">Save Profile</button>
  </form>
</div>
<?php require dirname(__DIR__) . '/includes/layout_bottom.php'; ?>
