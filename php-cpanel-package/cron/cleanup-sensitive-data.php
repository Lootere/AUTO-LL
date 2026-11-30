<?php
declare(strict_types=1);
/**
 * Cron: Purge expired encrypted DOB, portal passwords, and temporary applicant photos.
 * Recommended cPanel schedule: 0 * * * * php -q /home/USER/cron/cleanup-sensitive-data.php
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only.');
}

require_once dirname(__DIR__) . '/private/bootstrap.php';

$lockFile = fopen(PRIVATE_ROOT . '/logs/cleanup-sensitive.lock', 'c');
if (!$lockFile || !flock($lockFile, LOCK_EX | LOCK_NB)) {
    exit(0);
}

try {
    $stmt = db()->query(
        'SELECT id, photo_path, internal_order_id FROM applications
         WHERE sensitive_purged_at IS NULL
           AND (
             status IN ("SUCCESS", "FAILED")
             OR (sensitive_expires_at IS NOT NULL AND sensitive_expires_at <= NOW())
           )
         LIMIT 100'
    );
    $rows = $stmt->fetchAll();

    foreach ($rows as $row) {
        if (!empty($row['photo_path'])) {
            $safePath = realpath(PRIVATE_ROOT . '/uploads/' . basename($row['photo_path']));
            $uploadsDir = realpath(PRIVATE_ROOT . '/uploads');
            if ($safePath && $uploadsDir && str_starts_with($safePath, $uploadsDir . DIRECTORY_SEPARATOR) && is_file($safePath)) {
                @unlink($safePath);
            }
        }
        db()->prepare(
            'UPDATE applications
             SET dob_encrypted = NULL, portal_password_encrypted = NULL, photo_path = NULL, sensitive_purged_at = NOW()
             WHERE id = ?'
        )->execute([$row['id']]);

        AuditService::log('SYSTEM', null, 'SENSITIVE_DATA_PURGED', 'APPLICATION', $row['internal_order_id'], 'Retention policy cleanup');
    }
} finally {
    flock($lockFile, LOCK_UN);
    fclose($lockFile);
}
