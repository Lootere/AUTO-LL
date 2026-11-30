<?php
declare(strict_types=1);

final class NotificationService {
    public static function send(
        int $userId,
        string $type,
        string $title,
        string $message,
        ?string $referenceId = null
    ): void {
        $stmt = db()->prepare(
            'INSERT INTO notifications (user_id, type, title, message, reference_id)
             VALUES (?, ?, ?, ?, ?)'
        );
        $stmt->execute([$userId, $type, $title, $message, $referenceId]);
    }

    public static function unreadCount(int $userId): int {
        $stmt = db()->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
        $stmt->execute([$userId]);
        return (int)$stmt->fetchColumn();
    }
}
