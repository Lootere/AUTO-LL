<?php
declare(strict_types=1);

final class Database {
    private static ?PDO $instance = null;

    public static function getConnection(array $dbConfig): PDO {
        if (self::$instance !== null) {
            return self::$instance;
        }

        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=%s',
            $dbConfig['host'],
            (int)($dbConfig['port'] ?? 3306),
            $dbConfig['database'],
            $dbConfig['charset'] ?? 'utf8mb4'
        );

        self::$instance = new PDO($dsn, $dbConfig['username'], $dbConfig['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);

        return self::$instance;
    }
}
