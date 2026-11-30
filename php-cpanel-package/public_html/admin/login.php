<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';

if (!empty($_SESSION['admin_id'])) {
    header('Location: /admin/index.php');
    exit;
}

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        Security::verifyCsrf($_POST['csrf_token'] ?? '');
        $username = trim((string)($_POST['username'] ?? ''));
        $password = (string)($_POST['password'] ?? '');

        $stmt = db()->prepare('SELECT * FROM admins WHERE username = ? LIMIT 1');
        $stmt->execute([$username]);
        $admin = $stmt->fetch();

        if ($admin && !empty($admin['locked_until']) && strtotime($admin['locked_until']) > time()) {
            $error = 'Account temporarily locked due to failed attempts.';
        } elseif (!$admin || !password_verify($password, $admin['password_hash'])) {
            if ($admin) {
                $attempts = (int)$admin['failed_login_attempts'] + 1;
                $locked = $attempts >= 5 ? date('Y-m-d H:i:s', time() + 900) : null;
                db()->prepare('UPDATE admins SET failed_login_attempts = ?, locked_until = ? WHERE id = ?')
                    ->execute([$attempts, $locked, $admin['id']]);
            }
            $error = 'Invalid admin credentials.';
        } elseif ($admin['status'] !== 'ACTIVE') {
            $error = 'Admin account is disabled.';
        } else {
            db()->prepare('UPDATE admins SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = ?')
                ->execute([$admin['id']]);
            session_regenerate_id(true);
            $_SESSION['admin_id'] = (int)$admin['id'];
            AuditService::log('ADMIN', (int)$admin['id'], 'ADMIN_LOGIN');
            header('Location: /admin/index.php');
            exit;
        }
    } catch (Throwable $e) {
        $error = $e->getMessage();
    }
}
?>
<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Admin Login — LL Exam Portal</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-[#070D1A] text-slate-100 min-h-screen flex items-center justify-center p-4">
  <div class="w-full max-w-md rounded-2xl bg-[#0F172A] border border-slate-800 p-8 shadow-2xl">
    <h1 class="text-xl font-bold text-white mb-1">Admin Console Login</h1>
    <p class="text-xs text-slate-400 mb-6">Protected administrator access (no OTP login)</p>
    <?php if ($error): ?><div class="mb-4 rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-sm text-rose-300"><?= e($error) ?></div><?php endif; ?>
    <form method="post" class="space-y-4">
      <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
      <div>
        <label class="block text-xs text-slate-300 mb-1">Username</label>
        <input type="text" name="username" required class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2.5 text-sm text-white">
      </div>
      <div>
        <label class="block text-xs text-slate-300 mb-1">Password</label>
        <input type="password" name="password" required class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2.5 text-sm text-white">
      </div>
      <button type="submit" class="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white">Sign In as Admin</button>
    </form>
  </div>
</body>
</html>
