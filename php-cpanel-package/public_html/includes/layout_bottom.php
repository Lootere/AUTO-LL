    </main>
  </div>
</div>
<?php if (!empty($customerId)): ?>
<nav class="lg:hidden fixed bottom-0 inset-x-0 bg-[#0B1222]/95 border-t border-slate-800 flex justify-around py-2 text-xs">
  <a href="/dashboard.php" class="px-2 py-1 text-slate-300">Home</a>
  <a href="/services/ll-exam.php" class="px-2 py-1 text-slate-300">LL Exam</a>
  <a href="/applications/index.php" class="px-2 py-1 text-slate-300">Orders</a>
  <a href="/wallet/index.php" class="px-2 py-1 text-slate-300">Wallet</a>
  <a href="/profile/index.php" class="px-2 py-1 text-slate-300">Account</a>
</nav>
<?php endif; ?>
<script src="/assets/js/app.js"></script>
</body>
</html>
