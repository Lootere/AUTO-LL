<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/private/bootstrap.php';

$message = '';
$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        Security::verifyCsrf($_POST['csrf_token'] ?? '');
        $action = $_POST['action'] ?? 'request';
        if ($action === 'reset') {
            $token = trim((string)($_POST['token'] ?? ''));
            $newPass = (string)($_POST['new_password'] ?? '');
            if (strlen($newPass) < 8) {
                throw new RuntimeException('Password must be at least 8 characters.');
            }
            $tokenHash = hash('sha256', $token);
            $stmt = db()->prepare('SELECT id FROM users WHERE reset_token_hash = ? AND reset_token_expires_at > NOW() LIMIT 1');
            $stmt->execute([$tokenHash]);
            $u = $stmt->fetch();
            if (!$u) {
                throw new RuntimeException('Invalid or expired recovery token.');
            }
            db()->prepare('UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_token_expires_at = NULL WHERE id = ?')
                ->execute([password_hash($newPass, PASSWORD_DEFAULT), $u['id']]);
            AuditService::log('CUSTOMER', (int)$u['id'], 'PASSWORD_RESET_COMPLETED');
            $message = 'Your password has been updated. You can now sign in.';
        } else {
            $mobile = preg_replace('/\D+/', '', (string)($_POST['mobile'] ?? ''));
            $stmt = db()->prepare('SELECT id, email FROM users WHERE mobile = ? AND status = "ACTIVE" LIMIT 1');
            $stmt->execute([$mobile]);
            $u = $stmt->fetch();
            if ($u) {
                $rawToken = bin2hex(random_bytes(24));
                $tokenHash = hash('sha256', $rawToken);
                db()->prepare('UPDATE users SET reset_token_hash = ?, reset_token_expires_at = DATE_ADD(NOW(), INTERVAL 30 MINUTE) WHERE id = ?')
                    ->execute([$tokenHash, $u['id']]);
                AuditService::log('CUSTOMER', (int)$u['id'], 'PASSWORD_RECOVERY_REQUESTED');
                if (!empty($u['email'])) {
                    @mail($u['email'], 'LL Exam Portal Password Recovery', "Your secure recovery token (valid 30 min): $rawToken");
                }
            }
            $message = 'If your account is active, a recovery token has been issued to your registered email or can be verified via Admin Support.';
        }
    } catch (Throwable $e) {
        $error = $e->getMessage();
    }
}

$pageTitle = 'Password Recovery';
require __DIR__ . '/includes/layout_top.php';
?>
<div class="min-h-[80vh] flex items-center justify-center">
  <div class="w-full max-w-md rounded-2xl bg-[#0F172A] border border-slate-800 p-8 shadow-2xl space-y-6">
    <div>
      <h2 class="text-xl font-bold text-white">Secure Password Recovery</h2>
      <p class="text-xs text-slate-400 mt-1">Recovery uses time-limited SHA-256 tokens or admin-assisted verification.</p>
    </div>
    <?php if ($message): ?><div class="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-sm text-emerald-300"><?= e($message) ?></div><?php endif; ?>
    <?php if ($error): ?><div class="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-sm text-rose-300"><?= e($error) ?></div><?php endif; ?>
    <form method="post" class="space-y-3">
      <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
      <input type="hidden" name="action" value="request">
      <label class="block text-xs text-slate-300">Registered Mobile Number</label>
      <input type="tel" name="mobile" required pattern="[0-9]{10}" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
      <button type="submit" class="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2 text-sm font-semibold text-white">Request Recovery Token</button>
    </form>
    <form method="post" class="space-y-3 border-t border-slate-800 pt-4">
      <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
      <input type="hidden" name="action" value="reset">
      <label class="block text-xs text-slate-300">Recovery Token</label>
      <input type="text" name="token" required class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
      <label class="block text-xs text-slate-300">New Password</label>
      <input type="password" name="new_password" required minlength="8" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
      <button type="submit" class="w-full rounded-lg bg-slate-800 hover:bg-slate-700 py-2 text-sm font-semibold text-white">Reset Password</button>
    </form>
    <div class="text-center text-xs"><a href="/login.php" class="text-blue-400 hover:underline">Back to Login</a></div>
  </div>
</div>
<?php require __DIR__ . '/includes/layout_bottom.php'; ?>
