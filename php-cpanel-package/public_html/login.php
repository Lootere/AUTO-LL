<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/private/bootstrap.php';

if (!empty($_SESSION['customer_id'])) {
    header('Location: /dashboard.php');
    exit;
}

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        Security::verifyCsrf($_POST['csrf_token'] ?? '');
        $mobile = preg_replace('/\D+/', '', (string)($_POST['mobile'] ?? ''));
        $password = (string)($_POST['password'] ?? '');

        $stmt = db()->prepare('SELECT * FROM users WHERE mobile = ? LIMIT 1');
        $stmt->execute([$mobile]);
        $user = $stmt->fetch();

        if ($user && !empty($user['locked_until']) && strtotime($user['locked_until']) > time()) {
            $error = 'Too many failed attempts. Try again later.';
        } elseif (!$user || !password_verify($password, $user['password_hash'])) {
            if ($user) {
                $attempts = (int)$user['failed_login_attempts'] + 1;
                $lockedUntil = $attempts >= 5 ? date('Y-m-d H:i:s', time() + 900) : null;
                db()->prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?')
                    ->execute([$attempts, $lockedUntil, $user['id']]);
            }
            $error = 'Invalid mobile number or password.';
        } elseif ($user['status'] !== 'ACTIVE') {
            $error = 'Your account is currently blocked. Contact support.';
        } else {
            db()->prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = ?')
                ->execute([$user['id']]);
            session_regenerate_id(true);
            $_SESSION['customer_id'] = (int)$user['id'];
            AuditService::log('CUSTOMER', (int)$user['id'], 'CUSTOMER_LOGIN');
            header('Location: /dashboard.php');
            exit;
        }
    } catch (Throwable $e) {
        $error = $e->getMessage();
    }
}

$pageTitle = 'Customer Login';
require __DIR__ . '/includes/layout_top.php';
?>
<div class="min-h-[80vh] flex items-center justify-center">
  <div class="w-full max-w-md rounded-2xl bg-[#0F172A] border border-slate-800 p-8 shadow-2xl">
    <h2 class="text-2xl font-bold text-white mb-2">Sign in to LL Exam Portal</h2>
    <p class="text-sm text-slate-400 mb-6">Mobile number and password authentication</p>
    <?php if ($error): ?>
      <div class="mb-4 rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300"><?= e($error) ?></div>
    <?php endif; ?>
    <form method="post" class="space-y-4">
      <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
      <div>
        <label class="block text-xs font-medium text-slate-300 mb-1.5">Mobile Number</label>
        <input type="tel" name="mobile" required pattern="[0-9]{10}" maxlength="10" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white">
      </div>
      <div>
        <label class="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
        <input type="password" name="password" required class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white">
      </div>
      <button type="submit" class="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white">Sign In</button>
    </form>
    <div class="mt-6 flex items-center justify-between text-xs text-slate-400">
      <a href="/register.php" class="text-blue-400 hover:underline">Create Account</a>
      <a href="/forgot-password.php" class="text-slate-300 hover:underline">Forgot Password?</a>
      <a href="/admin/login.php" class="text-slate-400 hover:underline">Admin</a>
    </div>
  </div>
</div>
<?php require __DIR__ . '/includes/layout_bottom.php'; ?>
