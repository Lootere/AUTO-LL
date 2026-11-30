<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/private/bootstrap.php';

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        Security::verifyCsrf($_POST['csrf_token'] ?? '');
        $fullName = trim((string)($_POST['full_name'] ?? ''));
        $mobile = preg_replace('/\D+/', '', (string)($_POST['mobile'] ?? ''));
        $email = trim((string)($_POST['email'] ?? ''));
        $password = (string)($_POST['password'] ?? '');
        $confirm = (string)($_POST['confirm_password'] ?? '');

        if (strlen($fullName) < 2) {
            throw new RuntimeException('Full name is required.');
        }
        if (!preg_match('/^[6-9][0-9]{9}$/', $mobile)) {
            throw new RuntimeException('Enter a valid 10-digit Indian mobile number.');
        }
        if (strlen($password) < 8 || $password !== $confirm) {
            throw new RuntimeException('Passwords must match and be at least 8 characters.');
        }

        $pdo = db();
        $pdo->beginTransaction();
        $chk = $pdo->prepare('SELECT id FROM users WHERE mobile = ? LIMIT 1');
        $chk->execute([$mobile]);
        if ($chk->fetch()) {
            throw new RuntimeException('Mobile number is already registered.');
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $ins = $pdo->prepare('INSERT INTO users (full_name, mobile, email, password_hash) VALUES (?, ?, ?, ?)');
        $ins->execute([$fullName, $mobile, $email !== '' ? $email : null, $hash]);
        $userId = (int)$pdo->lastInsertId();

        $pdo->prepare('INSERT INTO wallets (user_id, balance) VALUES (?, 0.00)')->execute([$userId]);
        $pdo->commit();

        session_regenerate_id(true);
        $_SESSION['customer_id'] = $userId;
        AuditService::log('CUSTOMER', $userId, 'CUSTOMER_REGISTERED');
        header('Location: /dashboard.php');
        exit;
    } catch (Throwable $e) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        $error = $e->getMessage();
    }
}

$pageTitle = 'Register';
require __DIR__ . '/includes/layout_top.php';
?>
<div class="min-h-[80vh] flex items-center justify-center">
  <div class="w-full max-w-md rounded-2xl bg-[#0F172A] border border-slate-800 p-8 shadow-2xl">
    <h2 class="text-2xl font-bold text-white mb-2">Create Customer Account</h2>
    <p class="text-sm text-slate-400 mb-6">Register with your mobile number</p>
    <?php if ($error): ?>
      <div class="mb-4 rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300"><?= e($error) ?></div>
    <?php endif; ?>
    <form method="post" class="space-y-4">
      <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
      <div>
        <label class="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
        <input type="text" name="full_name" required class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white">
      </div>
      <div>
        <label class="block text-xs font-medium text-slate-300 mb-1.5">Mobile Number</label>
        <input type="tel" name="mobile" required pattern="[6-9][0-9]{9}" maxlength="10" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white">
      </div>
      <div>
        <label class="block text-xs font-medium text-slate-300 mb-1.5">Email (Optional)</label>
        <input type="email" name="email" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white">
      </div>
      <div>
        <label class="block text-xs font-medium text-slate-300 mb-1.5">Password (Min 8 chars)</label>
        <input type="password" name="password" required minlength="8" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white">
      </div>
      <div>
        <label class="block text-xs font-medium text-slate-300 mb-1.5">Confirm Password</label>
        <input type="password" name="confirm_password" required minlength="8" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white">
      </div>
      <button type="submit" class="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white">Register</button>
    </form>
    <div class="mt-6 text-center text-xs text-slate-400">
      Already have an account? <a href="/login.php" class="text-blue-400 hover:underline">Sign In</a>
    </div>
  </div>
</div>
<?php require __DIR__ . '/includes/layout_bottom.php'; ?>
