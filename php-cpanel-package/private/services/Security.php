<?php
declare(strict_types=1);

final class Security {
    public static function startSecureSession(array $config): void {
        if (PHP_SAPI === 'cli' || session_status() === PHP_SESSION_ACTIVE) {
            return;
        }
        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');

        session_name('ll_portal_sid');
        session_set_cookie_params([
            'lifetime' => (int)($config['app']['session_lifetime_seconds'] ?? 7200),
            'path' => '/',
            'secure' => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        session_start();

        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: SAMEORIGIN');
        header('Referrer-Policy: strict-origin-when-cross-origin');
    }

    public static function csrfToken(): string {
        if (empty($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }
        return $_SESSION['csrf_token'];
    }

    public static function verifyCsrf(?string $token): void {
        if (empty($_SESSION['csrf_token']) || !$token || !hash_equals($_SESSION['csrf_token'], $token)) {
            throw new RuntimeException('Invalid or expired CSRF token.');
        }
    }

    public static function requireCustomer(): int {
        if (empty($_SESSION['customer_id'])) {
            header('Location: /login.php');
            exit;
        }
        $stmt = db()->prepare('SELECT id, status FROM users WHERE id = ? LIMIT 1');
        $stmt->execute([$_SESSION['customer_id']]);
        $user = $stmt->fetch();
        if (!$user || $user['status'] !== 'ACTIVE') {
            session_destroy();
            header('Location: /login.php?blocked=1');
            exit;
        }
        return (int)$user['id'];
    }

    public static function requireAdmin(): int {
        if (empty($_SESSION['admin_id'])) {
            header('Location: /admin/login.php');
            exit;
        }
        $stmt = db()->prepare('SELECT id, status FROM admins WHERE id = ? LIMIT 1');
        $stmt->execute([$_SESSION['admin_id']]);
        $admin = $stmt->fetch();
        if (!$admin || $admin['status'] !== 'ACTIVE') {
            session_destroy();
            header('Location: /admin/login.php');
            exit;
        }
        return (int)$admin['id'];
    }

    public static function encryptSensitive(string $plaintext, array $config): string {
        $keyHex = $config['app']['encryption_key_hex'] ?? '';
        $key = hex2bin($keyHex);
        if ($key === false || strlen($key) !== 32) {
            throw new RuntimeException('Invalid 32-byte encryption_key_hex configured.');
        }
        $iv = random_bytes(12);
        $tag = '';
        $ciphertext = openssl_encrypt($plaintext, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($ciphertext === false) {
            throw new RuntimeException('Sensitive encryption failed.');
        }
        return base64_encode($iv . $tag . $ciphertext);
    }

    public static function decryptSensitive(string $encoded, array $config): string {
        $key = hex2bin($config['app']['encryption_key_hex'] ?? '');
        if ($key === false || strlen($key) !== 32) {
            throw new RuntimeException('Invalid encryption key.');
        }
        $raw = base64_decode($encoded, true);
        if ($raw === false || strlen($raw) < 28) {
            throw new RuntimeException('Corrupted encrypted payload.');
        }
        $iv = substr($raw, 0, 12);
        $tag = substr($raw, 12, 16);
        $ciphertext = substr($raw, 28);
        $plain = openssl_decrypt($ciphertext, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($plain === false) {
            throw new RuntimeException('Unable to decrypt sensitive payload.');
        }
        return $plain;
    }

    private static function encodeAsJpegDataUrl(string $bytes, string $mime, int $maxBytes): string {
        if ($mime === 'image/jpeg') {
            return 'data:image/jpeg;base64,' . base64_encode($bytes);
        }
        if ($mime === 'image/png' && function_exists('imagecreatefromstring') && function_exists('imagejpeg')) {
            $img = @imagecreatefromstring($bytes);
            if ($img !== false) {
                $width = imagesx($img);
                $height = imagesy($img);
                $canvas = imagecreatetruecolor($width, $height);
                $white = imagecolorallocate($canvas, 255, 255, 255);
                imagefill($canvas, 0, 0, $white);
                imagecopy($canvas, $img, 0, 0, 0, 0, $width, $height);
                imagedestroy($img);

                foreach ([90, 80, 70, 58] as $quality) {
                    ob_start();
                    imagejpeg($canvas, null, $quality);
                    $jpegBytes = (string)ob_get_clean();
                    if ($jpegBytes !== '' && strlen($jpegBytes) <= $maxBytes) {
                        imagedestroy($canvas);
                        return 'data:image/jpeg;base64,' . base64_encode($jpegBytes);
                    }
                }
                imagedestroy($canvas);
                throw new RuntimeException('Converted JPEG photo exceeds maximum allowed file size.');
            }
        }
        throw new RuntimeException('Applicant photo must be cropped/encoded as JPEG (data:image/jpeg;base64,...).');
    }

    public static function validateImageUpload(array $file, int $maxBytes): array {
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            throw new RuntimeException('Photo upload failed.');
        }
        if (($file['size'] ?? 0) <= 0 || $file['size'] > $maxBytes) {
            throw new RuntimeException('Photo exceeds maximum allowed file size.');
        }
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($file['tmp_name']);
        $allowed = ['image/jpeg' => 'jpg', 'image/png' => 'png'];
        if (!isset($allowed[$mime])) {
            throw new RuntimeException('Only JPG/JPEG and PNG images are permitted.');
        }
        $imgInfo = @getimagesize($file['tmp_name']);
        if ($imgInfo === false) {
            throw new RuntimeException('Uploaded file is not a valid image.');
        }
        $bytes = file_get_contents($file['tmp_name']);
        if ($bytes === false || $bytes === '') {
            throw new RuntimeException('Unable to read uploaded photo.');
        }
        $base64 = self::encodeAsJpegDataUrl($bytes, $mime, $maxBytes);
        return ['mime' => 'image/jpeg', 'ext' => 'jpg', 'base64' => $base64];
    }

    public static function validateBase64Image(string $dataUrl, int $maxBytes): array {
        if (!preg_match('/^data:(image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+\/=\r\n]+)$/i', trim($dataUrl), $matches)) {
            throw new RuntimeException('Cropped photo must be a valid JPEG image.');
        }
        $bytes = base64_decode($matches[2], true);
        if ($bytes === false || strlen($bytes) === 0 || strlen($bytes) > $maxBytes) {
            throw new RuntimeException('Cropped photo exceeds maximum allowed file size.');
        }
        $imgInfo = @getimagesizefromstring($bytes);
        if ($imgInfo === false) {
            throw new RuntimeException('Cropped photo is not a valid image.');
        }
        $rawMime = strtolower($matches[1]);
        $mime = $rawMime === 'image/jpg' ? 'image/jpeg' : $rawMime;
        $base64 = self::encodeAsJpegDataUrl($bytes, $mime, $maxBytes);
        return ['mime' => 'image/jpeg', 'ext' => 'jpg', 'base64' => $base64];
    }

    public static function redactSecrets(array $payload): array {
        $sensitiveKeys = ['password', 'portal_password', 'api_key', 'user_token', 'customPhoto', 'dob'];
        foreach ($payload as $k => $v) {
            if (in_array($k, $sensitiveKeys, true)) {
                $payload[$k] = '[REDACTED]';
            } elseif (is_array($v)) {
                $payload[$k] = self::redactSecrets($v);
            }
        }
        return $payload;
    }
}
