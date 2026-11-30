<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$adminId = Security::requireAdmin();

$msg = '';
$keys = [
    'site_name', 'll_exam_price', 'll_exam_enabled',
    'password_reset_price', 'password_reset_enabled', 'password_reset_verified_with_provider',
    'whatsapp_support_url', 'whatsapp_support_number', 'whatsapp_group_url', 'print_portal_url',
    'll_api_base_url', 'll_api_key', 'upi_gateway_base_url', 'upi_gateway_user_token',
    'max_photo_size_kb', 'sensitive_retention_hours'
];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    Security::verifyCsrf($_POST['csrf_token'] ?? '');
    $stmt = db()->prepare('INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)');
    foreach ($keys as $k) {
        if (isset($_POST[$k])) {
            $val = trim((string)$_POST[$k]);
            if (in_array($k, ['ll_api_key', 'upi_gateway_user_token'], true) && $val === '') {
                continue; // Preserve existing secret when left blank
            }
            $stmt->execute([$k, $val]);
        }
    }
    AuditService::log('ADMIN', $adminId, 'SETTINGS_UPDATED', 'SETTINGS', 'GLOBAL', 'Updated pricing/API/site settings');
    $msg = 'Settings saved. New pricing applies to future orders only.';
}

$pageTitle = 'API, Gateway, Pricing & Website Settings';
require __DIR__ . '/includes/admin_top.php';
?>
<div class="max-w-3xl rounded-xl bg-[#0F172A] border border-slate-800 p-6 space-y-4">
  <?php if ($msg): ?><div class="p-3 rounded bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300"><?= e($msg) ?></div><?php endif; ?>
  <form method="post" class="grid md:grid-cols-2 gap-4 text-sm">
    <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
    <div><label class="text-xs text-slate-400">Site Name</label><input type="text" name="site_name" value="<?= e(app_setting('site_name')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2"></div>
    <div><label class="text-xs text-slate-400">LL Exam Price (INR)</label><input type="number" step="0.01" name="ll_exam_price" value="<?= e(app_setting('ll_exam_price', '100.00')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2 font-mono"></div>
    <div><label class="text-xs text-slate-400">Password Reset Price (INR)</label><input type="number" step="0.01" name="password_reset_price" value="<?= e(app_setting('password_reset_price', '10.00')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2 font-mono"></div>
    <div><label class="text-xs text-slate-400">LL Exam Enabled (1/0)</label><input type="text" name="ll_exam_enabled" value="<?= e(app_setting('ll_exam_enabled', '1')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2 font-mono"></div>
    <div><label class="text-xs text-slate-400">Password Reset Enabled (1/0)</label><input type="text" name="password_reset_enabled" value="<?= e(app_setting('password_reset_enabled', '1')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2 font-mono"></div>
    <div><label class="text-xs text-slate-400">Provider Verified type=resend (1/0)</label><input type="text" name="password_reset_verified_with_provider" value="<?= e(app_setting('password_reset_verified_with_provider', '1')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2 font-mono"></div>
    <div><label class="text-xs text-slate-400">WhatsApp Support URL</label><input type="url" name="whatsapp_support_url" value="<?= e(app_setting('whatsapp_support_url')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2"></div>
    <div><label class="text-xs text-slate-400">WhatsApp Support Number</label><input type="text" name="whatsapp_support_number" value="<?= e(app_setting('whatsapp_support_number')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2"></div>
    <div><label class="text-xs text-slate-400">WhatsApp Group URL</label><input type="url" name="whatsapp_group_url" value="<?= e(app_setting('whatsapp_group_url')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2"></div>
    <div><label class="text-xs text-slate-400">Print Portal URL</label><input type="url" name="print_portal_url" value="<?= e(app_setting('print_portal_url')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2"></div>
    <div><label class="text-xs text-slate-400">LL API Base URL</label><input type="url" name="ll_api_base_url" value="<?= e(app_setting('ll_api_base_url')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2"></div>
    <div><label class="text-xs text-slate-400">LL API Key (leave blank to keep)</label><input type="password" name="ll_api_key" placeholder="••••••" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2"></div>
    <div><label class="text-xs text-slate-400">UPI Gateway Base URL</label><input type="url" name="upi_gateway_base_url" value="<?= e(app_setting('upi_gateway_base_url')) ?>" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2"></div>
    <div><label class="text-xs text-slate-400">UPI User Token (leave blank to keep)</label><input type="password" name="upi_gateway_user_token" placeholder="••••••" class="w-full mt-1 rounded bg-slate-900 border border-slate-700 px-3 py-2"></div>
    <div class="md:col-span-2 pt-2"><button type="submit" class="px-6 py-2.5 rounded-lg bg-blue-600 font-semibold text-white">Save Configuration</button></div>
  </form>
</div>
</main></body></html>
