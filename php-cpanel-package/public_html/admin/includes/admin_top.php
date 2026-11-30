<?php
/** Shared Admin Header */
?>
<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title><?= e($pageTitle ?? 'Admin') ?> — LL Exam Portal Admin</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-[#070D1A] text-slate-100 min-h-screen flex">
<aside class="w-64 border-r border-slate-800 bg-[#0B1222] p-4 hidden lg:flex lg:flex-col gap-1 text-sm">
  <div class="px-3 py-3 font-bold text-white text-base">LL Portal Admin</div>
  <a href="/admin/index.php" class="px-3 py-2 rounded-lg hover:bg-slate-800">Dashboard</a>
  <a href="/admin/users.php" class="px-3 py-2 rounded-lg hover:bg-slate-800">All Users</a>
  <a href="/admin/applications.php" class="px-3 py-2 rounded-lg hover:bg-slate-800">Applications</a>
  <a href="/admin/applications.php?status=pending" class="px-3 py-2 rounded-lg hover:bg-slate-800">Pending Applications</a>
  <a href="/admin/applications.php?status=success" class="px-3 py-2 rounded-lg hover:bg-slate-800">Successful Applications</a>
  <a href="/admin/applications.php?status=failed" class="px-3 py-2 rounded-lg hover:bg-slate-800">Failed Applications</a>
  <a href="/admin/wallet.php" class="px-3 py-2 rounded-lg hover:bg-slate-800">Transfer Balance</a>
  <a href="/admin/payments.php" class="px-3 py-2 rounded-lg hover:bg-slate-800">Payment Transactions</a>
  <a href="/admin/refunds.php" class="px-3 py-2 rounded-lg hover:bg-slate-800">Refund Management</a>
  <a href="/admin/complaints.php" class="px-3 py-2 rounded-lg hover:bg-slate-800">Complaints</a>
  <a href="/admin/notifications.php" class="px-3 py-2 rounded-lg hover:bg-slate-800">Notifications</a>
  <a href="/admin/settings.php" class="px-3 py-2 rounded-lg hover:bg-slate-800">API, Gateway, Pricing &amp; Site</a>
  <a href="/admin/audit-logs.php" class="px-3 py-2 rounded-lg hover:bg-slate-800">Admin Audit Logs</a>
  <a href="/admin/logout.php" class="mt-auto px-3 py-2 rounded-lg text-rose-400 hover:bg-rose-500/10">Logout</a>
</aside>
<main class="flex-1 p-6 max-w-7xl mx-auto w-full space-y-6">
  <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
    <h1 class="text-xl font-bold text-white"><?= e($pageTitle ?? 'Admin Console') ?></h1>
    <div class="flex items-center gap-2.5">
      <a href="/admin/wallet.php" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white">Transfer Balance</a>
      <a href="/admin/logout.php" class="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300">Logout</a>
    </div>
  </div>
