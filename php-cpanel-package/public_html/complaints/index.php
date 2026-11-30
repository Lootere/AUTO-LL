<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        Security::verifyCsrf($_POST['csrf_token'] ?? '');
        $subject = trim((string)($_POST['subject'] ?? ''));
        $desc = trim((string)($_POST['description'] ?? ''));
        $cat = (string)($_POST['category'] ?? 'OTHER');
        $appId = !empty($_POST['application_id']) ? (int)$_POST['application_id'] : null;

        if (strlen($subject) < 4 || strlen($desc) < 10) {
            throw new RuntimeException('Subject and description are required.');
        }

        $code = 'CMP' . date('Ymd') . strtoupper(bin2hex(random_bytes(3)));
        db()->prepare('INSERT INTO complaints (complaint_code, user_id, application_id, category, subject, description) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$code, $customerId, $appId, $cat, $subject, $desc]);
        header('Location: /complaints/index.php');
        exit;
    } catch (Throwable $e) {
        $error = $e->getMessage();
    }
}

$appsStmt = db()->prepare('SELECT id, internal_order_id, application_number FROM applications WHERE user_id = ? ORDER BY id DESC LIMIT 30');
$appsStmt->execute([$customerId]);
$myApps = $appsStmt->fetchAll();

$cmpStmt = db()->prepare('SELECT * FROM complaints WHERE user_id = ? ORDER BY id DESC');
$cmpStmt->execute([$customerId]);
$complaints = $cmpStmt->fetchAll();

$pageTitle = 'Complaints';
require dirname(__DIR__) . '/includes/layout_top.php';
?>
<div class="grid lg:grid-cols-3 gap-6">
  <form method="post" class="rounded-xl bg-[#0F172A] border border-slate-800 p-5 space-y-3 h-fit">
    <h3 class="text-sm font-semibold text-white">Submit New Complaint</h3>
    <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
    <?php if ($error): ?><div class="text-xs text-rose-400"><?= e($error) ?></div><?php endif; ?>
    <select name="category" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
      <option value="APPLICATION_DELAY">Application Delay</option>
      <option value="PAYMENT_ISSUE">Payment Issue</option>
      <option value="REFUND_DISPUTE">Refund Dispute</option>
      <option value="SCREENSHOT_ISSUE">Screenshot Issue</option>
      <option value="OTHER">Other</option>
    </select>
    <select name="application_id" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
      <option value="">No specific application</option>
      <?php foreach ($myApps as $ma): ?>
        <option value="<?= (int)$ma['id'] ?>"><?= e($ma['internal_order_id']) ?> (<?= e($ma['application_number']) ?>)</option>
      <?php endforeach; ?>
    </select>
    <input type="text" name="subject" required placeholder="Subject" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white">
    <textarea name="description" required rows="4" placeholder="Describe the issue" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"></textarea>
    <button type="submit" class="w-full rounded-lg bg-blue-600 py-2 text-sm font-semibold text-white">Submit Complaint</button>
  </form>
  <div class="lg:col-span-2 space-y-4">
    <?php foreach ($complaints as $c): ?>
      <div class="rounded-xl bg-[#0F172A] border border-slate-800 p-5 space-y-2">
        <div class="flex items-center justify-between">
          <div class="font-semibold text-white"><?= e($c['subject']) ?></div>
          <span class="text-xs font-mono text-blue-300"><?= e($c['status']) ?></span>
        </div>
        <div class="text-xs text-slate-400 font-mono"><?= e($c['complaint_code']) ?> · <?= e($c['category']) ?> · <?= e($c['created_at']) ?></div>
        <p class="text-sm text-slate-300"><?= e($c['description']) ?></p>
      </div>
    <?php endforeach; ?>
  </div>
</div>
<?php require dirname(__DIR__) . '/includes/layout_bottom.php'; ?>
