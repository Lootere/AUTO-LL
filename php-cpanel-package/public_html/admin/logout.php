<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
unset($_SESSION['admin_id']);
session_regenerate_id(true);
header('Location: /admin/login.php');
exit;
