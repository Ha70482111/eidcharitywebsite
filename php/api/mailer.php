<?php
// Sends the site's e-mail to visitors: through a real mailbox (SMTP, settings in api/smtp.php) when one is set up, else through PHP mail().

define('EID_SMTP_FILE', getenv('EID_SMTP_FILE') ?: __DIR__ . '/smtp.php');

/** Settings from api/smtp.php: ['state' => missing|broken|incomplete|ready, 'host', 'port', 'user', 'password']. */
function smtp_config()
{
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    if (!is_file(EID_SMTP_FILE)) return $cfg = ['state' => 'missing'];
    ob_start();
    try {
        $c = require EID_SMTP_FILE;
    } catch (Throwable $e) { // a typo in this file must not take the whole site down
        error_log('[eid] smtp.php: ' . $e->getMessage());
        $c = null;
    }
    ob_end_clean();
    if (!is_array($c)) return $cfg = ['state' => 'broken'];
    foreach (['host', 'user'] as $k) $c[$k] = trim((string)($c[$k] ?? ''));
    $c['password'] = (string)($c['password'] ?? '');
    $c['port'] = (int)($c['port'] ?? 465) ?: 465;
    $c['state'] = $c['host'] !== '' && $c['password'] !== '' && filter_var($c['user'], FILTER_VALIDATE_EMAIL) ? 'ready' : 'incomplete';
    return $cfg = $c;
}

/** Sends one message through the mailbox; throws with the server's answer when it is refused. */
function smtp_send($to, $from, $message)
{
    $c = smtp_config();
    $test = getenv('EID_TEST') === '1' && $c['host'] === '127.0.0.1'; // the automated tests' server has no TLS
    $s = @stream_socket_client(($c['port'] === 465 ? 'ssl://' : 'tcp://') . $c['host'] . ':' . $c['port'], $no, $err, 10);
    if (!$s) throw new RuntimeException('connect: ' . ($err ?: 'TLS'));
    stream_set_timeout($s, 15);
    $say = function ($line, $want) use ($s) {
        if ($line !== null) {
            $data = $line . "\r\n";
            for ($n = 0; $n < strlen($data); $n += $w) if (!($w = @fwrite($s, substr($data, $n)))) throw new RuntimeException('connection lost');
        }
        $answer = '';
        do {
            $l = fgets($s, 1024);
            if ($l === false) throw new RuntimeException('no answer');
            $answer .= $l;
        } while (isset($l[3]) && $l[3] === '-');
        if (strpos($answer, (string)$want) !== 0) throw new RuntimeException(trim(str($answer, 300)));
    };
    try {
        $me = substr(strrchr($c['user'], '@'), 1);
        $say(null, 220);
        $say("EHLO $me", 250);
        if ($c['port'] !== 465 && !$test) { // never send the password without encryption
            $say('STARTTLS', 220);
            if (!@stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) throw new RuntimeException('STARTTLS failed');
            $say("EHLO $me", 250);
        }
        $say('AUTH LOGIN', 334);
        $say(base64_encode($c['user']), 334);
        $say(base64_encode($c['password']), 235);
        $say("MAIL FROM:<$from>", 250);
        $say("RCPT TO:<$to>", 25);
        $say('DATA', 354);
        $say(preg_replace('/^\./m', '..', rtrim($message)) . "\r\n.", 250);
        @fwrite($s, "QUIT\r\n");
    } finally {
        fclose($s);
    }
}

/**
 * Sends a message with a text and an HTML part. $from may be empty: the mailbox, or noreply@ the site's domain.
 * With $strict a mailbox that fails is an error (the admin sees why); otherwise the message still goes out through mail().
 */
function eid_mail($to, $from, $name, $replyTo, $subject, $text, $html, $strict = false)
{
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) return false;
    $c = smtp_config();
    $host = preg_replace('/:\d+$/', '', preg_replace('/[^A-Za-z0-9.:\-]/', '', $_SERVER['HTTP_HOST'] ?? '')) ?: 'localhost';
    if (!filter_var($from, FILTER_VALIDATE_EMAIL)) $from = $c['state'] === 'ready' ? $c['user'] : "noreply@$host";
    $domain = substr(strrchr($from, '@'), 1);
    $b64 = function ($s) { return '=?UTF-8?B?' . base64_encode($s) . '?='; };
    $mark = 'eid-' . bin2hex(random_bytes(12));
    $part = function ($type, $body) use ($mark) {
        return "--$mark\r\nContent-Type: $type; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($body));
    };
    $headers = ['From: ' . $b64($name) . " <$from>", 'Date: ' . gmdate('D, d M Y H:i:s') . ' +0000', 'Message-ID: <' . bin2hex(random_bytes(16)) . "@$domain>",
        'MIME-Version: 1.0', "Content-Type: multipart/alternative; boundary=\"$mark\"", 'Auto-Submitted: auto-generated'];
    // an address whose domain takes no mail (e.g. one left from the sample content) makes the message look forged
    if (filter_var($replyTo, FILTER_VALIDATE_EMAIL) && strcasecmp($replyTo, $from) && @checkdnsrr(substr(strrchr($replyTo, '@'), 1) . '.', 'MX')) $headers[] = "Reply-To: $replyTo";
    $body = $part('text/plain', $text) . $part('text/html', $html) . "--$mark--\r\n";
    if ($c['state'] === 'ready') {
        try {
            smtp_send($to, $c['user'], implode("\r\n", array_merge(["To: $to", 'Subject: ' . $b64($subject)], $headers)) . "\r\n\r\n" . $body);
            return true;
        } catch (RuntimeException $e) {
            error_log('[eid] SMTP: ' . $e->getMessage());
            if ($strict) throw new HttpError(502, 'صندوق البريد رفض الإرسال. راجع بيانات ملف api/smtp.php. (' . $e->getMessage() . ')');
        }
    }
    if (!function_exists('mail')) return false;
    $h = implode("\r\n", $headers);
    return @mail($to, $b64($subject), $body, $h, '-f' . escapeshellarg($from)) || @mail($to, $b64($subject), $body, $h); // some hosts refuse -f
}
