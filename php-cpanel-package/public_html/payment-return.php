<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/private/bootstrap.php';
$customerId = Security::requireCustomer();

$orderId = trim((string)($_GET['order_id'] ?? $_GET['orderId'] ?? ''));
$resultMessage = 'Pending verification';
$status = 'PENDING';

if ($orderId !== '') {
    db()->prepare(
        'INSERT INTO payment_webhooks (merchant_order_id, gateway_order_id, source_ip, payload_raw, verification_status)
         VALUES (?, ?, ?, ?, "UNVERIFIED_RETURN")'
    )->execute([$orderId, $orderId, $_SERVER['REMOTE_ADDR'] ?? null, json_encode($_GET)]);

    try {
        $check = PaymentGatewayService::verifyAndCreditOrder($orderId);
        $status = $check['status'];
        $resultMessage = $status === 'COMPLETED'
            ? 'Payment verified server-to-server and credited to your wallet.'
            : 'Payment status is currently ' . $status . '. Pending payments are automatically reconciled.';
    } catch (Throwable $e) {
        $resultMessage = 'Verification deferred: ' . $e->getMessage();
    }
}

$pageTitle = 'Payment Return';
require __DIR__ . '/includes/layout_top.php';
?>
<div class="max-w-lg mx-auto rounded-2xl bg-[#0F172A] border border-slate-800 p-8 text-center space-y-4">
  <h2 class="text-xl font-bold text-white">Payment Status: <?= e($status) ?></h2>
  <p class="text-sm text-slate-300"><?= e($resultMessage) ?></p>
  <a href="/wallet/index.php" class="inline-block px-5 py-2.5 rounded-lg bg-blue-600 text-sm font-semibold text-white">Return to Wallet</a>
</div>
<?php require __DIR__ . '/includes/layout_bottom.php'; ?>
