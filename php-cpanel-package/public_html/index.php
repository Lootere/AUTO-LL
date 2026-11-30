<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/private/bootstrap.php';

if (!empty($_SESSION['customer_id'])) {
    header('Location: /dashboard.php');
    exit;
}
header('Location: /login.php');
exit;
