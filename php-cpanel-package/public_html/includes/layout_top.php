<?php
/**
 * Shared Customer Layout Header (Dark Navy & Electric Blue 3D SaaS)
 */
$siteName = app_setting('site_name', 'LL Exam Portal');
$waSupport = app_setting('whatsapp_support_url', 'https://wa.me/9454956489');
$waGroup = app_setting('whatsapp_group_url', 'https://chat.whatsapp.com/DnxukM62o1l3hGD4sCSvxL');
$printPortal = app_setting('print_portal_url', 'https://shivaprint.xyz');
$unread = isset($customerId) ? NotificationService::unreadCount($customerId) : 0;
$walletBal = isset($customerId) ? WalletService::getBalance($customerId) : '0.00';
$currentPath = $_SERVER['REQUEST_URI'] ?? '';
?>
<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title><?= e($pageTitle ?? $siteName) ?> — <?= e($siteName) ?></title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://cdn.jsdelivr.net/npm/sweetalert2@11"></script>
  <link rel="stylesheet" href="/assets/css/app.css">
</head>
<body class="bg-[#070D1A] text-slate-100 min-h-screen">
<div class="flex min-h-screen">
  <?php if (!empty($customerId)): ?>
  <aside class="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-800/80 bg-[#0B1222] p-4 gap-2">
    <div class="px-3 py-3 text-lg font-bold tracking-tight text-white"><?= e($siteName) ?></div>
    <nav class="flex-1 flex flex-col gap-1 text-sm">
      <a href="/dashboard.php" class="px-3 py-2.5 rounded-lg hover:bg-slate-800/70 <?= str_contains($currentPath, 'dashboard.php') ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-300' ?>">Dashboard</a>
      <a href="/services/ll-exam.php" class="px-3 py-2.5 rounded-lg hover:bg-slate-800/70 <?= str_contains($currentPath, 'll-exam.php') ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-300' ?>">LL Exam Apply</a>
      <a href="/services/password-reset.php" class="px-3 py-2.5 rounded-lg hover:bg-slate-800/70 <?= str_contains($currentPath, 'password-reset.php') ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-300' ?>">Password Reset</a>
      <a href="/applications/index.php" class="px-3 py-2.5 rounded-lg hover:bg-slate-800/70 <?= str_contains($currentPath, '/applications/') ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-300' ?>">My Applications</a>
      <a href="/wallet/index.php" class="px-3 py-2.5 rounded-lg hover:bg-slate-800/70 <?= str_contains($currentPath, '/wallet/index.php') ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-300' ?>">Wallet</a>
      <a href="/wallet/transactions.php" class="px-3 py-2.5 rounded-lg hover:bg-slate-800/70 <?= str_contains($currentPath, 'transactions.php') ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-300' ?>">Transactions</a>
      <a href="/complaints/index.php" class="px-3 py-2.5 rounded-lg hover:bg-slate-800/70 <?= str_contains($currentPath, '/complaints/') ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-300' ?>">Complaints</a>
      <a href="/notifications/index.php" class="px-3 py-2.5 rounded-lg hover:bg-slate-800/70 flex items-center justify-between <?= str_contains($currentPath, '/notifications/') ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-300' ?>">
        <span>Notifications</span>
        <?php if ($unread > 0): ?><span class="text-xs font-mono text-blue-300"><?= $unread ?></span><?php endif; ?>
      </a>
      <a href="/profile/index.php" class="px-3 py-2.5 rounded-lg hover:bg-slate-800/70 <?= str_contains($currentPath, '/profile/') ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-300' ?>">Profile</a>
      <div class="my-2 border-t border-slate-800/80"></div>
      <a href="<?= e($waSupport) ?>" target="_blank" rel="noopener noreferrer" class="px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800/70">Help & Support</a>
      <a href="<?= e($waGroup) ?>" target="_blank" rel="noopener noreferrer" class="px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800/70">Join WhatsApp Group</a>
      <a href="<?= e($printPortal) ?>" target="_blank" rel="noopener noreferrer" class="px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800/70">Print Portal</a>
      <a href="/logout.php" class="mt-auto px-3 py-2.5 rounded-lg text-rose-400 hover:bg-rose-500/10">Logout</a>
    </nav>
  </aside>
  <?php endif; ?>
  <div class="flex-1 flex flex-col min-w-0">
    <?php if (!empty($customerId)): ?>
    <header class="h-16 border-b border-slate-800/80 bg-[#0B1222]/90 backdrop-blur px-6 flex items-center justify-between">
      <h1 class="text-base font-semibold text-white"><?= e($pageTitle ?? 'Dashboard') ?></h1>
      <div class="flex items-center gap-3">
        <a href="/wallet/index.php" class="text-sm font-mono text-blue-300 hover:text-blue-200">Wallet: INR <?= e($walletBal) ?></a>
        <a href="/services/ll-exam.php" class="hidden sm:inline-block px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white">Apply LL Exam</a>
        <a href="/logout.php" class="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300">Logout</a>
      </div>
    </header>
    <?php endif; ?>
    <main class="flex-1 p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
