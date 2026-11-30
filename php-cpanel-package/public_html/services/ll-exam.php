<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$price = (float)app_setting('ll_exam_price', '100.00');
$providerRate = (float)app_setting('ll_exam_provider_rate', '80.00');
$enabled = app_setting('ll_exam_enabled', '1') === '1';
$maxKb = (int)app_setting('max_photo_size_kb', '512');
$error = '';
$success = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        Security::verifyCsrf($_POST['csrf_token'] ?? '');
        if (!$enabled) {
            throw new RuntimeException('LL Exam service is currently disabled by administrator.');
        }

        $appNo = strtoupper(trim((string)($_POST['application_number'] ?? '')));
        $dobRaw = str_replace(['/', '.'], '-', trim((string)($_POST['dob'] ?? '')));
        if (preg_match('/^(\d{1,2})-(\d{1,2})-(\d{4})$/', $dobRaw, $dm)) {
            $dob = str_pad($dm[1], 2, '0', STR_PAD_LEFT) . '-' . str_pad($dm[2], 2, '0', STR_PAD_LEFT) . '-' . $dm[3];
        } else {
            $dob = $dobRaw;
        }
        $portalPass = (string)($_POST['portal_password'] ?? '');

        if (!preg_match('/^[A-Z0-9\-\/]{5,40}$/', $appNo)) {
            throw new RuntimeException('Enter a valid Application Number.');
        }
        if (!preg_match('/^\d{2}-\d{2}-\d{4}$/', $dob)) {
            throw new RuntimeException('Date of Birth must be in DD-MM-YYYY format.');
        }
        if (strlen(trim($portalPass)) < 1) {
            throw new RuntimeException('Applicant-authorized portal password is required.');
        }
        $llCfg = LlApiService::getConfig();
        if ($llCfg['api_key'] === '') {
            throw new RuntimeException('LL API key is not configured in Admin Settings.');
        }
        $croppedBase64 = trim((string)($_POST['cropped_photo_base64'] ?? ''));
        if ($croppedBase64 !== '') {
            $img = Security::validateBase64Image($croppedBase64, $maxKb * 1024);
        } elseif (!empty($_FILES['custom_photo']) && ($_FILES['custom_photo']['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK) {
            $img = Security::validateImageUpload($_FILES['custom_photo'], $maxKb * 1024);
        } else {
            throw new RuntimeException('Applicant photo upload and crop is mandatory.');
        }
        $internalOrderId = 'LL' . date('YmdHis') . strtoupper(bin2hex(random_bytes(3)));
        $retentionHours = (int)app_setting('sensitive_retention_hours', '24');

        $pdo = db();
        $pdo->beginTransaction();
        $dupStmt = $pdo->prepare(
            'SELECT id FROM applications WHERE user_id = ? AND application_number = ? AND service_type = "LL_EXAM" AND status IN ("SUBMITTING", "PENDING", "PENDING_REVIEW") LIMIT 1'
        );
        $dupStmt->execute([$customerId, $appNo]);
        if ($dupStmt->fetch()) {
            throw new RuntimeException('An active LL Exam request for this Application Number is already in progress.');
        }

        WalletService::applyLedgerEntry(
            $customerId,
            'SERVICE_DEBIT',
            'DEBIT',
            $price,
            'svc_debit_' . $internalOrderId,
            'LL Exam Apply (' . $appNo . ')',
            'APPLICATION',
            $internalOrderId
        );

        global $CONFIG;
        $ins = $pdo->prepare(
            'INSERT INTO applications
            (user_id, internal_order_id, service_type, provider_operation, application_number, dob_encrypted, portal_password_encrypted, customer_price_snapshot, provider_rate_snapshot, status, sensitive_expires_at)
             VALUES (?, ?, "LL_EXAM", "exam", ?, ?, ?, ?, ?, "SUBMITTING", DATE_ADD(NOW(), INTERVAL ? HOUR))'
        );
        $ins->execute([
            $customerId,
            $internalOrderId,
            $appNo,
            Security::encryptSensitive($dob, $CONFIG),
            Security::encryptSensitive($portalPass, $CONFIG),
            number_format($price, 2, '.', ''),
            number_format($providerRate, 2, '.', ''),
            $retentionHours,
        ]);
        $appId = (int)$pdo->lastInsertId();
        $pdo->commit();

        try {
            $apiRes = LlApiService::submitLlExam($appNo, $dob, $portalPass, $img['base64'], $internalOrderId);
            $providerOrderId = LlApiService::extractProviderOrderId($apiRes['data']);
            $rawStatus = is_string($apiRes['data']['status'] ?? null) && trim($apiRes['data']['status']) !== ''
                ? trim($apiRes['data']['status'])
                : 'PENDING';
            $explicitReject = (($apiRes['data']['success'] ?? null) === false)
                || in_array(strtoupper($rawStatus), ['ERROR', 'FAIL', 'FAILED', 'REJECTED'], true);
            $providerMsg = '';
            foreach (['message', 'error', 'reason', 'msg'] as $mk) {
                if (!empty($apiRes['data'][$mk]) && is_scalar($apiRes['data'][$mk])) {
                    $providerMsg = trim((string)$apiRes['data'][$mk]);
                    break;
                }
            }
            if ($providerOrderId === '' && $explicitReject) {
                $reason = $providerMsg !== '' ? $providerMsg : 'Provider rejected LL Exam submission.';
                db()->prepare('UPDATE applications SET status = "FAILED", provider_raw_status = ?, failure_reason = ?, completed_at = NOW(), last_synced_at = NOW() WHERE id = ?')
                    ->execute([$rawStatus, $reason, $appId]);
                RefundService::processAutomaticRefund($appId);
                $error = 'Provider rejected submission (' . $reason . '). Amount automatically refunded to your wallet.';
            } elseif ($providerOrderId === '') {
                throw new RuntimeException($providerMsg !== '' ? $providerMsg : 'Provider did not return order_id. Marked for reconciliation.');
            } else {
                db()->prepare('UPDATE applications SET provider_order_id = ?, status = "PENDING", provider_raw_status = ?, last_synced_at = NOW() WHERE id = ?')
                    ->execute([$providerOrderId, $rawStatus, $appId]);
                NotificationService::send($customerId, 'APP_SUBMITTED', 'LL Exam Submitted', "Order $internalOrderId submitted for $appNo.", $internalOrderId);
                header('Location: /applications/index.php?tab=pending');
                exit;
            }
        } catch (Throwable $apiErr) {
            if (str_starts_with($apiErr->getMessage(), 'PROVIDER_REJECTED')) {
                db()->prepare('UPDATE applications SET status = "FAILED", failure_reason = ?, completed_at = NOW(), last_synced_at = NOW() WHERE id = ?')
                    ->execute([$apiErr->getMessage(), $appId]);
                RefundService::processAutomaticRefund($appId);
                $error = 'Provider rejected submission: ' . $apiErr->getMessage() . ' (Amount refunded to wallet).';
            } else {
                db()->prepare('UPDATE applications SET status = "PENDING_REVIEW", failure_reason = ? WHERE id = ?')
                    ->execute(['Provider handoff pending reconciliation: ' . $apiErr->getMessage(), $appId]);
                $error = 'Application recorded (' . $internalOrderId . ') and placed in PENDING_REVIEW for reconciliation: ' . $apiErr->getMessage();
            }
        }
    } catch (Throwable $e) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        $error = $e->getMessage();
    }
}

$pageTitle = 'LL Exam Apply';
require dirname(__DIR__) . '/includes/layout_top.php';
?>
<div class="max-w-2xl rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-5">
  <div class="flex items-center justify-between border-b border-slate-800 pb-4">
    <div>
      <h2 class="text-lg font-bold text-white">LL Exam Application</h2>
      <p class="text-xs text-slate-400">Encrypted handling with automatic status tracking</p>
    </div>
    <div class="text-right">
      <div class="text-xs text-slate-400">Service Fee</div>
      <div class="text-xl font-bold font-mono text-blue-400">INR <?= number_format($price, 2) ?></div>
    </div>
  </div>
  <?php if ($error): ?><div class="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-sm text-rose-300"><?= e($error) ?></div><?php endif; ?>
  <form id="ll-exam-form" method="post" enctype="multipart/form-data" class="space-y-4" data-confirm-price="INR <?= number_format($price, 2) ?>" data-max-kb="<?= $maxKb ?>">
    <input type="hidden" name="csrf_token" value="<?= e(Security::csrfToken()) ?>">
    <input type="hidden" name="cropped_photo_base64" id="cropped_photo_base64" value="">
    <div>
      <label class="block text-xs text-slate-300 mb-1">Application Number</label>
      <input type="text" name="application_number" required placeholder="e.g. 5185912026" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2.5 text-sm text-white">
    </div>
    <div>
      <label class="block text-xs text-slate-300 mb-1">Date of Birth (DD-MM-YYYY)</label>
      <input type="text" name="dob" required placeholder="05-04-2002" pattern="\d{2}-\d{2}-\d{4}" class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2.5 text-sm text-white">
    </div>
    <div>
      <label class="block text-xs text-slate-300 mb-1">Applicant-Authorized Portal Password</label>
      <input type="password" name="portal_password" required class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2.5 text-sm text-white">
    </div>
    <div>
      <label class="block text-xs text-slate-300 mb-1">Applicant Photo <span class="text-rose-400">*</span> (Mandatory · Auto-opens cropper · Max <?= $maxKb ?> KB)</label>
      <div class="flex flex-wrap items-center gap-3">
        <input id="php-custom-photo" type="file" name="custom_photo" accept="image/jpeg,image/png" required class="text-sm text-slate-300">
        <button type="button" id="btn-recrop-photo" class="hidden px-3 py-1.5 rounded-lg bg-blue-600/20 border border-blue-500/30 text-xs font-medium text-blue-300">Re-crop Photo</button>
      </div>
      <div id="cropped-preview-wrap" class="hidden mt-3 flex items-center gap-3">
        <img id="cropped-preview-img" src="" alt="Cropped applicant photo preview" class="w-24 h-28 rounded-xl object-cover border border-slate-700">
        <span class="text-xs text-emerald-400">Cropped JPEG ready for CSC1.TOP submission</span>
      </div>
    </div>
    <button type="submit" class="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white">Confirm &amp; Submit (INR <?= number_format($price, 2) ?>)</button>
  </form>
</div>

<div id="ll-cropper-modal" class="hidden fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Crop Applicant Photo">
  <div class="rounded-2xl bg-[#0F172A] border border-slate-700 max-w-md w-full p-5 space-y-4">
    <div class="flex items-center justify-between border-b border-slate-800 pb-3">
      <div>
        <h3 class="text-base font-bold text-white">Crop Applicant Photo</h3>
        <p class="text-xs text-slate-400">Drag to align face inside the frame before submitting</p>
      </div>
      <button type="button" id="crop-close-btn" class="px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-slate-300">Close</button>
    </div>
    <div class="flex justify-center">
      <canvas id="php-crop-canvas" width="340" height="340" class="rounded-xl border border-slate-700 cursor-grab touch-none max-w-full"></canvas>
    </div>
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
          <button type="button" data-crop-aspect="3:4" class="crop-aspect-btn px-2.5 py-1 rounded text-xs font-mono bg-blue-600 text-white">3:4</button>
          <button type="button" data-crop-aspect="1:1" class="crop-aspect-btn px-2.5 py-1 rounded text-xs font-mono text-slate-400">1:1</button>
          <button type="button" data-crop-aspect="4:3" class="crop-aspect-btn px-2.5 py-1 rounded text-xs font-mono text-slate-400">4:3</button>
        </div>
        <button type="button" id="crop-rotate-btn" class="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-medium text-slate-200">Rotate 90°</button>
      </div>
      <div class="flex items-center gap-3">
        <span class="text-xs text-slate-400">Zoom</span>
        <input id="crop-zoom-range" type="range" min="1" max="3" step="0.05" value="1.15" class="flex-1 accent-blue-500">
        <span id="crop-zoom-label" class="text-xs font-mono text-slate-300 w-10 text-right">1.2x</span>
      </div>
      <div id="crop-error-box" class="hidden rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300"></div>
    </div>
    <div class="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
      <button type="button" id="crop-cancel-btn" class="px-4 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200">Cancel</button>
      <button type="button" id="crop-apply-btn" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white">Crop &amp; Use Photo</button>
    </div>
  </div>
</div>
<?php require dirname(__DIR__) . '/includes/layout_bottom.php'; ?>
