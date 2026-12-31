<?php
// SkipCash online payments. Flow: /pay (donor's details) → POST /api/pay creates the payment → the donor pays on
// SkipCash → they come back to /pay/result, and SkipCash calls /api/pay/webhook. A donation becomes "paid" only
// after a signed webhook or SkipCash's own answer says so, never from what the browser sends.
// Keys live in api/skipcash.php (see skipcash.sample.php), outside git.

define('EID_SKIPCASH_FILE', getenv('EID_SKIPCASH_FILE') ?: __DIR__ . '/skipcash.php');
const EID_PAY_KEYS = ['client_id', 'key_id', 'key_secret', 'webhook_key'];
const EID_PAY_MAX = 1000000;
// SkipCash statusId → ours. 7 and 8 (refund in progress / refund failed) change nothing.
const EID_PAY_STATUS = [0 => 'pending', 1 => 'pending', 2 => 'paid', 3 => 'canceled', 4 => 'failed', 5 => 'failed', 6 => 'refunded'];

/** Settings from api/skipcash.php: ['state' => missing|broken|incomplete|ready, 'missing' => [...], ...keys]. */
function pay_config()
{
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    if (!is_file(EID_SKIPCASH_FILE)) return $cfg = ['state' => 'missing', 'missing' => EID_PAY_KEYS, 'mode' => 'sandbox'];
    ob_start(); // stray text around the PHP tags must not end up in API answers
    try {
        $c = require EID_SKIPCASH_FILE;
    } catch (Throwable $e) { // a typo in this file must not take the whole site down
        error_log('[eid] skipcash.php: ' . $e->getMessage());
        $c = null;
    }
    ob_end_clean();
    if (!is_array($c)) return $cfg = ['state' => 'broken', 'missing' => [], 'mode' => 'sandbox'];
    foreach (EID_PAY_KEYS as $k) $c[$k] = trim((string)($c[$k] ?? ''));
    $c['missing'] = array_values(array_filter(EID_PAY_KEYS, function ($k) use ($c) { return $c[$k] === ''; }));
    $c['mode'] = strtolower(trim((string)($c['mode'] ?? ''))) === 'live' ? 'live' : 'sandbox';
    $c['state'] = $c['missing'] ? 'incomplete' : 'ready';
    return $cfg = $c;
}

/** Sandbox payments take no real money, so only a browser with testing switched on in /admin sees them. */
function pay_enabled()
{
    $c = pay_config();
    return $c['state'] === 'ready' && ($c['mode'] === 'live' || ($_COOKIE['eid_pay_test'] ?? '') === '1');
}

/** The site's own payment page, used wherever no other payment link is set in /admin. */
function pay_default_url() { return pay_enabled() ? '/pay' : ''; }

function pay_api($method, $path, $auth, array $body = null)
{
    $c = pay_config();
    $base = $c['mode'] === 'live' ? 'https://api.skipcash.app' : 'https://skipcashtest.azurewebsites.net';
    if (getenv('EID_TEST') === '1' && getenv('EID_SKIPCASH_URL')) $base = getenv('EID_SKIPCASH_URL');
    if (!function_exists('curl_init')) throw new HttpError(500, 'إضافة cURL غير مفعلة على السيرفر');
    $ch = curl_init($base . '/api/v1/payments' . $path);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 25, CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json', 'Authorization: ' . $auth]]);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    $raw = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    $res = is_string($raw) ? json_decode($raw, true) : null;
    if ($code !== 200 || !is_array($res) || !is_array($res['resultObj'] ?? null)) {
        $why = is_array($res) ? jenc(array_intersect_key($res, array_flip(['returnCode', 'errorCode', 'errorMessage', 'validationErrors']))) : '';
        error_log("[eid] SkipCash $method HTTP $code $err " . str($why, 500));
        return null;
    }
    return $res['resultObj'];
}

/** SkipCash signature: the non-empty fields, in this order, as "Key=value,Key=value" → HMAC-SHA256 → base64. */
function pay_sign(array $data, array $fields, $key)
{
    $parts = [];
    foreach ($fields as $f) if (isset($data[$f]) && (string)$data[$f] !== '') $parts[] = $f . '=' . $data[$f];
    return base64_encode(hash_hmac('sha256', implode(',', $parts), $key, true));
}

function is_uuid($v) { return is_string($v) && (bool)preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i', $v); }
function uuid4()
{
    $b = random_bytes(16);
    $b[6] = chr(ord($b[6]) & 0x0f | 0x40);
    $b[8] = chr(ord($b[8]) & 0x3f | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

/** Amount in dirhams (1 QAR = 100), or an error. */
function pay_cents($v)
{
    $s = is_int($v) || is_float($v) ? (string)$v : trim(str($v, 20));
    if (!preg_match('/^\d{1,9}(\.\d{1,2})?$/', $s)) throw new HttpError(400, 'مبلغ التبرع غير صالح');
    return (int)round((float)$s * 100);
}
function pay_money($cents) { return number_format($cents / 100, 2, '.', ''); }

/** Names go to SkipCash without special characters. */
function pay_name($v, $label)
{
    $s = trim(preg_replace('/\s+/u', ' ', preg_replace('/[^\p{L}\p{M}\s]/u', ' ', str($v, 60))));
    if ($s === '') throw new HttpError(400, "اكتب $label");
    return $s;
}

/** Digits with a country code (+974…); 8 digits alone are a Qatari number. */
function pay_phone($v)
{
    $s = strtr(str($v, 40), array_combine(['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'], range(0, 9)));
    $s = preg_replace('/[^\d+]/', '', $s);
    if (strpos($s, '00') === 0) $s = '+' . substr($s, 2);
    if (preg_match('/^\d{8}$/', $s)) $s = '+974' . $s;
    elseif (preg_match('/^974\d{8}$/', $s)) $s = '+' . $s;
    if (!preg_match('/^\+[1-9]\d{7,13}$/', $s)) throw new HttpError(400, 'اكتب رقم الجوال مع مفتاح الدولة، مثال: ⁦+97455555555⁩');
    return $s;
}

/** The donation's lines: [['id', 'name', 'amount'], …]; campaign names come from the database, not the browser. */
function pay_items($raw, $total, $category)
{
    if (!is_array($raw) || !$raw) $raw = [['id' => 'general', 'amount' => pay_money($total)]];
    if (count($raw) > 50) throw new HttpError(400, 'عدد المشاريع كبير، قسّمها على أكثر من عملية');
    $out = [];
    $sum = 0;
    foreach ($raw as $r) {
        if (!is_array($r)) throw new HttpError(400, 'بيانات التبرع غير صالحة');
        $id = str($r['id'] ?? '', 200);
        $cents = pay_cents($r['amount'] ?? '');
        if ($cents <= 0) throw new HttpError(400, 'مبلغ التبرع غير صالح');
        $sum += $cents;
        if (preg_match('/^\d+$/', $id)) {
            $rows = q("SELECT i.content, s.content AS sec FROM section_items i JOIN sections s ON s.id = i.section_id
                WHERE i.id = ? AND i.is_visible = 1 AND s.is_visible = 1 AND s.type IN (" . EID_PROJECT_TYPES . ')', [(int)$id]);
            if (!$rows) throw new HttpError(404, 'أحد المشاريع لم يعد متاحًا، راجع السلة');
            $cur = trim((string)(jparse($rows[0]['sec'])['currency'] ?? ''));
            if (!in_array($cur, ['', 'QAR', 'QR', 'ر.ق', 'ريال', 'ريال قطري'], true)) throw new HttpError(400, 'الدفع الإلكتروني متاح بالريال القطري فقط');
            $n = jparse($rows[0]['content'])['name'] ?? [];
            $name = is_array($n) ? (($n['ar'] ?? '') ?: ($n['en'] ?? '')) : (string)$n;
        } else {
            // for a cart, $category lists the names of all its lines, so it describes a general donation only when that is the one line
            $cat = trim(strpos($id, 'general:') === 0 ? substr($id, 8) : (count($raw) === 1 ? $category : ''));
            $name = 'تبرع عام' . (!in_array($cat, ['', 'تبرع عام', 'General donation'], true) ? ' - ' . $cat : '');
            $id = 'general';
        }
        $out[] = ['id' => $id, 'name' => str($name, 200), 'amount' => pay_money($cents)];
    }
    if ($sum !== $total) throw new HttpError(400, 'إجمالي التبرع لا يطابق المشاريع، راجع السلة');
    return $out;
}

function donation_by($col, $v)
{
    $rows = q("SELECT * FROM donations WHERE $col = ? ORDER BY id DESC LIMIT 1", [$v]);
    return $rows ? $rows[0] : null;
}

/**
 * Applies a status that came from SkipCash. Events can arrive late, twice or out of order, so a paid donation
 * never goes back to failed or canceled. A paid amount that differs from ours is kept aside for the owner.
 */
function pay_apply(array $d, $statusId, $amount, $paymentId, $visaId, $card)
{
    $new = is_numeric($statusId) ? (EID_PAY_STATUS[(int)$statusId] ?? null) : null;
    if ($new === null || $new === 'pending') return;
    if ($new === 'paid' && (!is_numeric($amount) || (int)round((float)$amount * 100) !== (int)round((float)$d['amount'] * 100))) {
        error_log("[eid] SkipCash amount mismatch for {$d['ref']}");
        $new = 'review';
    }
    if ($new === 'paid' || $new === 'review') {
        $r = q("UPDATE donations SET status = ?, paid_at = ?, payment_id = ?, visa_id = ?, card_type = ?, gateway = NULL, gateway_at = NULL WHERE id = ? AND status NOT IN ('paid', 'refunded', 'review')",
            [$new, gmdate('c'), str($paymentId, 40), str($visaId, 64), str($card, 40), (int)$d['id']]);
        if ($new === 'paid' && $r['affectedRows'] === 1) receipt_on_paid($d['id']); // only the first notice of a payment gets here
    } elseif ($new === 'refunded') {
        q("UPDATE donations SET status = 'refunded' WHERE id = ?", [(int)$d['id']]);
    } else {
        q("UPDATE donations SET status = ?, gateway = NULL, gateway_at = NULL WHERE id = ? AND status IN ('pending', 'failed', 'canceled')", [$new, (int)$d['id']]);
    }
}

/**
 * Keeps SkipCash's own answer about a finished payment (network, finish time, reason…) for the Excel file and the
 * payment's details. Personal data, card numbers and links are left out. pay_apply() clears it when the status changes.
 */
function pay_keep_answer(array $d, array $p)
{
    $new = is_numeric($p['statusId'] ?? null) ? (EID_PAY_STATUS[(int)$p['statusId']] ?? null) : null;
    if ($new === null || $new === 'pending') return;
    $was = ['paid', 'refunded', 'review'];
    if ($new !== $d['status'] && !(in_array($new, $was, true) && in_array($d['status'], $was, true))) return; // about another try
    $keep = [];
    foreach ($p as $k => $v) {
        if (is_scalar($v) && (string)$v !== '' && !preg_match('/name|phone|mail|url|token|number|nubmer|key|street|address|city|postal/i', (string)$k)) $keep[str($k, 60)] = is_string($v) ? str($v, 300) : $v;
    }
    q('UPDATE donations SET gateway = ?, gateway_at = ? WHERE id = ?', [jenc($keep), gmdate('c'), (int)$d['id']]);
}

/** What the kept answer says, whatever the letter case of its field names. */
function pay_answer(array $r)
{
    $a = array_change_key_case(jparse($r['gateway'] ?? null));
    $pick = function (array $keys) use ($a) {
        foreach ($keys as $k) if (isset($a[$k]) && trim((string)$a[$k]) !== '') return trim((string)$a[$k]);
        return '';
    };
    $code = $pick(['reasoncode', 'responsecode']);
    $text = $pick(['reasondescription', 'reasonmessage', 'reasontext', 'reason', 'responsemessage', 'responsedescription']);
    $finished = $pick(['finisheddate', 'finishedat']);
    if ($finished !== '') {
        $t = strtotime($finished . (preg_match('/(Z|[+-]\d\d:?\d\d)$/i', $finished) ? '' : ' UTC'));
        // without a time zone it is either UTC or Qatar time: the one closer to the time the payment started
        $start = strtotime($r['created_at']);
        if ($t && !preg_match('/(Z|[+-]\d\d:?\d\d)$/i', $finished) && abs($t - EID_QATAR_TIME - $start) < abs($t - $start)) $t -= EID_QATAR_TIME;
        $finished = $t && $t > 0 ? gmdate('c', $t) : '';
    }
    return ['card_type' => $r['card_type'] !== '' ? $r['card_type'] : $pick(['cardtype']), 'visa_id' => $r['visa_id'] !== '' ? $r['visa_id'] : $pick(['visaid']),
        'scheme' => $pick(['scheme', 'cardscheme', 'cardbrand', 'network']), 'finished_at' => $finished !== '' ? $finished : $r['paid_at'],
        'reason' => $text !== '' && $code !== '' && strpos($code, $text) === false ? "$code - $text" : ($code !== '' ? $code : $text)];
}

/** Asks SkipCash about a payment and applies its answer to the donation the payment belongs to; returns that donation. */
function pay_refresh($paymentId)
{
    if (!is_uuid($paymentId) || pay_config()['state'] !== 'ready') return null;
    $p = pay_api('GET', '/' . $paymentId, pay_config()['client_id']);
    $ref = $p ? str($p['transactionId'] ?? '', 40) : '';
    $d = $ref !== '' ? donation_by('ref', $ref) : null;
    if (!$d) return null;
    pay_apply($d, $p['statusId'] ?? null, $p['amount'] ?? null, $p['id'] ?? $paymentId, $p['visaId'] ?? '', $p['cardType'] ?? '');
    pay_keep_answer(donation_by('ref', $ref), $p);
    return donation_by('ref', $ref);
}

// ── public routes ───────────────────────────────────────────────────────────
// What the /pay page needs: the site's header and footer, and whether payments are on.
route('GET', '/api/pay', function () {
    $menu = array_map('menu_row', q('SELECT * FROM menu_items WHERE is_visible = 1'));
    return ['settings' => (object)get_setting('site', []), 'menu' => build_tree($menu),
        'pay' => ['enabled' => pay_enabled(), 'test' => pay_config()['mode'] !== 'live'],
        'donor' => ($d = donor_current()) ? donor_row($d) : null];
});

route('POST', '/api/pay', function ($ctx) {
    if (!pay_enabled()) throw new HttpError(503, 'بوابة الدفع غير مفعلة بعد');
    $b = $ctx['body'];
    $c = pay_config();
    $total = pay_cents($b['amount'] ?? '');
    if ($total < 100 || $total > EID_PAY_MAX * 100) throw new HttpError(400, 'مبلغ التبرع غير صالح');
    if (($b['type'] ?? 'once') !== 'once') throw new HttpError(400, 'التبرع الشهري غير متاح حاليًا');
    $category = trim(str($b['category'] ?? '', 200));
    $items = pay_items($b['items'] ?? null, $total, $category);
    $first = pay_name($b['first_name'] ?? '', 'الاسم الأول');
    $last = pay_name($b['last_name'] ?? '', 'اسم العائلة');
    $phone = pay_phone($b['phone'] ?? '');
    $email = trim(str($b['email'] ?? '', 200));
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) throw new HttpError(400, 'راجع البريد الإلكتروني');
    $ip = substr(hash('sha256', $ctx['ip'] . app_secret()), 0, 32);
    if ((int)q('SELECT COUNT(*) AS n FROM donations WHERE ip = ? AND created_at > ?', [$ip, gmdate('c', time() - 3600)])[0]['n'] >= 30) {
        throw new HttpError(429, 'محاولات كثيرة، حاول بعد ساعة');
    }
    $gift = null;
    if (is_array($b['gift'] ?? null)) {
        $gift = [];
        foreach (['occasion' => 100, 'from' => 60, 'to' => 60, 'phone' => 20, 'message' => 400, 'card' => 6000] as $k => $max) $gift[$k] = trim(str($b['gift'][$k] ?? '', $max));
        if (!preg_match('/^[\w-]*$/', $gift['card'])) $gift['card'] = '';
    }

    $ref = 'EID' . strtoupper(bin2hex(random_bytes(10)));
    $donor = donor_current(); // null: a guest
    $row = q('INSERT INTO donations (ref, status, is_test, amount, name, phone, email, created_at, ip, donor_id, guest_key, content) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$ref, 'pending', $c['mode'] === 'live' ? 0 : 1, pay_money($total), "$first $last", $phone, $email, gmdate('c'), $ip,
            $donor ? (int)$donor['id'] : null, $donor ? null : donor_guest_key(), jenc(['items' => $items, 'gift' => $gift, 'lang' => ($b['lang'] ?? '') === 'en' ? 'en' : 'ar'])]);

    $host = preg_replace('/[^A-Za-z0-9.:\-]/', '', $_SERVER['HTTP_HOST'] ?? '');
    $data = ['Uid' => uuid4(), 'KeyId' => $c['key_id'], 'Amount' => pay_money($total), 'FirstName' => $first, 'LastName' => $last, 'Phone' => $phone,
        // SkipCash's documented form for a customer who gave no e-mail
        'Email' => $email !== '' ? $email : ltrim($phone, '+') . '@' . preg_replace('/:\d+$/', '', $host), 'TransactionId' => $ref];
    $auth = pay_sign($data, array_keys($data), $c['key_secret']);
    $p = pay_api('POST', '', $auth, $data + ['ReturnUrl' => "https://$host/pay/result", 'WebhookUrl' => "https://$host/api/pay/webhook"]);
    if (!$p || !is_uuid($p['id'] ?? null) || !preg_match('#^https://#', (string)($p['payUrl'] ?? ''))) {
        q("UPDATE donations SET status = 'failed' WHERE id = ?", [$row['insertId']]);
        throw new HttpError(502, 'تعذر الاتصال ببوابة الدفع، حاول مرة أخرى بعد قليل');
    }
    q('UPDATE donations SET payment_id = ? WHERE id = ?', [$p['id'], $row['insertId']]);
    return ['ref' => $ref, 'pay_url' => $p['payUrl']];
});

// The result page asks here with the reference and/or the payment id SkipCash adds to the return link.
// Answers without the donor's personal details.
route('GET', '/api/pay/status', function () {
    $ref = str($_GET['ref'] ?? '', 40);
    $id = str($_GET['id'] ?? '', 40);
    $d = $ref !== '' ? donation_by('ref', $ref) : null;
    if (!$d && is_uuid($id)) $d = donation_by('payment_id', $id);
    if (!$d) $d = pay_refresh($id); // a retried payment has a new id; SkipCash tells which donation it is for
    elseif (!in_array($d['status'], ['paid', 'refunded', 'review'], true)) {
        $new = is_uuid($id) ? pay_refresh($id) : null;
        if ($new && $new['ref'] === $d['ref']) $d = $new;
        if ($d['status'] !== 'paid' && $d['payment_id'] !== $id) {
            $new = pay_refresh($d['payment_id']);
            if ($new && $new['ref'] === $d['ref']) $d = $new;
        }
    }
    if (!$d) throw new HttpError(404, 'عملية التبرع غير موجودة');
    if ($d['status'] === 'paid' && $d['receipt_no'] === null) { // paid before receipts existed
        receipts_issue_missing();
        $d = donation_by('ref', $d['ref']);
    }
    $c = jparse($d['content']);
    $donor = donor_current();
    return ['ref' => $d['ref'], 'in_account' => $donor && (int)$d['donor_id'] === (int)$donor['id'], 'status' => $d['status'] === 'review' ? 'pending' : $d['status'], 'test' => (bool)(int)$d['is_test'],
        'amount' => (float)$d['amount'], 'items' => $c['items'] ?? [], 'receipt_no' => $d['status'] === 'paid' ? $d['receipt_no'] : null,
        'paid_at' => $d['paid_at'], 'receipt_mailed' => $d['receipt_mailed_at'] !== null, 'gift_card' => $c['gift']['card'] ?? ''];
});

// SkipCash calls this when a payment finishes; anything but 200 makes it try again later.
route('POST', '/api/pay/webhook', function ($ctx) {
    $c = pay_config();
    if ($c['state'] !== 'ready') throw new HttpError(503, 'بوابة الدفع غير مفعلة بعد');
    $b = $ctx['body'];
    foreach ($b as $v) if (is_array($v)) throw new HttpError(400, 'بيانات غير صالحة');
    $sig = pay_sign($b, ['PaymentId', 'Amount', 'StatusId', 'TransactionId', 'Custom1', 'VisaId'], $c['webhook_key']);
    if (!hash_equals($sig, trim(auth_header()))) throw new HttpError(401, 'توقيع غير صحيح');
    $d = donation_by('ref', str($b['TransactionId'] ?? '', 40));
    if ($d) pay_apply($d, $b['StatusId'] ?? null, $b['Amount'] ?? null, $b['PaymentId'] ?? '', $b['VisaId'] ?? '', $b['CardType'] ?? '');
    return ['ok' => true];
});

// ── admin routes ────────────────────────────────────────────────────────────
function donation_row($r)
{
    $c = jparse($r['content']);
    $a = pay_answer($r);
    return ['id' => (int)$r['id'], 'ref' => $r['ref'], 'status' => $r['status'], 'is_test' => (bool)(int)$r['is_test'], 'amount' => (float)$r['amount'],
        'name' => $r['name'], 'phone' => $r['phone'], 'email' => $r['email'], 'created_at' => $r['created_at'], 'paid_at' => $r['paid_at'],
        'payment_id' => $r['payment_id'], 'visa_id' => $a['visa_id'], 'card_type' => $a['card_type'],
        'scheme' => $a['scheme'], 'finished_at' => $a['finished_at'], 'reason' => $a['reason'],
        'items' => $c['items'] ?? [], 'gift' => $c['gift'] ?? null, 'receipt_no' => $r['receipt_no'], 'receipt_mailed_at' => $r['receipt_mailed_at']];
}
route('GET', '/api/admin/donations', function () {
    receipts_issue_missing();
    $c = pay_config();
    $sum = q("SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS t FROM donations WHERE status = 'paid' AND is_test = 0")[0];
    return ['donations' => array_map('donation_row', q('SELECT * FROM donations ORDER BY id DESC LIMIT 2000')),
        'receipt' => (object)receipt_settings(), 'mailbox' => ['state' => smtp_config()['state'], 'user' => smtp_config()['user'] ?? ''], 'paid_count' => (int)$sum['n'], 'paid_total' => (float)$sum['t'],
        'gateway' => ['state' => $c['state'], 'mode' => $c['mode'], 'missing' => $c['missing']]]; // never the keys themselves
});
// Before an Excel file: asks SkipCash for the details of finished payments that have none yet, a few at a time, newest
// first. The browser repeats the call with the answer's "before" until "left" is 0. It never changes a status.
route('POST', '/api/admin/donations/fill', function ($ctx) {
    eid_ensure_schema();
    $c = pay_config();
    $test = empty($ctx['body']['test']) ? 0 : 1;
    $out = ['left' => 0, 'before' => intv($ctx['body']['before'] ?? 0), 'failed' => 0, 'stopped' => false];
    if ($c['state'] !== 'ready' || $test !== ($c['mode'] === 'live' ? 0 : 1)) return $out; // the live gateway doesn't know sandbox payments, nor the other way round
    if ($out['before'] <= 0) $out['before'] = PHP_INT_MAX;
    $todo = "FROM donations WHERE is_test = ? AND id < ? AND gateway_at IS NULL AND payment_id <> '' AND status <> 'pending'";
    $row = 0; // failures in a row
    $start = microtime(true);
    foreach (q("SELECT * $todo ORDER BY id DESC LIMIT 10", [$test, $out['before']]) as $d) {
        $p = pay_api('GET', '/' . $d['payment_id'], $c['client_id']);
        if ($p && ($p['transactionId'] ?? '') === $d['ref']) { pay_keep_answer($d, $p); $row = 0; }
        else { $out['failed']++; $row++; }
        $out['before'] = (int)$d['id'];
        if ($row >= 3 || microtime(true) - $start > 12) break;
    }
    $out['left'] = (int)q("SELECT COUNT(*) AS n $todo", [$test, $out['before']])[0]['n'];
    $out['stopped'] = $row >= 3;
    return $out;
});
route('POST', '/api/admin/donations/:id/check', function ($ctx) {
    $id = intv($ctx['params']['id']);
    $d = must_find('donations', $id, 'التبرع');
    if (!pay_refresh($d['payment_id'])) throw new HttpError(502, 'SkipCash لم يرد بحالة هذه العملية، راجعها من لوحة التاجر');
    return donation_row(must_find('donations', $id, 'التبرع'));
});
