<?php
declare(strict_types=1);

final class AuditService {
    public static function log(
        string $actorType,
        ?int $actorId,
        string $action,
        ?string $targetType = null,
        ?string $targetId = null,
        ?string $reason = null,
        array $metadata = []
    ): void {
        $stmt = db()->prepare(
            'INSERT INTO audit_logs (actor_type, actor_id, action, target_type, target_id, reason, metadata_json, ip_address)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $actorType,
            $actorId,
            $action,
            $targetType,
            $targetId,
            $reason,
            $metadata ? json_encode($metadata, JSON_UNESCAPED_SLASHES) : null,
            $_SERVER['REMOTE_ADDR'] ?? 'CLI',
        ]);
    }
}
