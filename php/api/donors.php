<?php
// Donor accounts (/account). An account is optional: /pay works for guests too. A donation belongs to an account through
// donations.donor_id, set when the donor is signed in while donating, or later by donor_link() for earlier guest donations.
// Donors are not admins: they have their own table, their own cookie and their own signing key.

const EID_DONOR_COOKIE = 'eid_donor';
const EID_GUEST_COOKIE = 'eid_guest';
const EID_DONOR_TTL = 2592000; // 30 days
const EID_GUEST_TTL = 86400; // how long a guest can still turn a donation into an account's from the same browser

// ── signed tokens and cookies ───────────────────────────────────────────────
/** $use (session, verify, reset) is part of the signature, so one kind of token never works as another. */
function donor_sign($use, array $data, $ttl)
{
    $p = b64url(json_encode($data + ['exp' => time() + $ttl]));
    return $p . '.' . b64url(hash_hmac('sha256', "donor-$use.$p", app_secret(), true));
}
function donor_unsign($use, $token)
{
    if (!is_string($token) || substr_count($token, '.') !== 1) return null;
    list($p, $sig) = explode('.', $token);
    if (!hash_equals(b64url(hash_hmac('sha256', "donor-$use.$p", app_secret(), true)), $sig)) return null;
    $d = json_decode(b64url_decode($p), true);
    return is_array($d) && ($d['exp'] ?? 0) >= time() ? $d : null;
}
function donor_cookie($name, $value, $ttl)
{
    $https = ($_SERVER['HTTPS'] ?? '') === 'on' || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    setcookie($name, $value, ['expires' => $value === '' ? 1 : time() + $ttl, 'path' => '/', 'secure' => $https, 'httponly' => true, 'samesite' => 'Lax']);
}
function donor_sign_in(array $d) { donor_cookie(EID_DONOR_COOKIE, donor_sign('session', ['id' => (int)$d['id'], 'v' => (int)$d['session_v']], EID_DONOR_TTL), EID_DONOR_TTL); }

function donor_by_id($id) { return q('SELECT * FROM donors WHERE id = ?', [(int)$id])[0] ?? null; }

/** The signed-in donor, or null. A changed password raises session_v, which signs every other device out. */
function donor_current()
{
    $t = donor_unsign('session', $_COOKIE[EID_DONOR_COOKIE] ?? '');
    $d = $t ? donor_by_id($t['id']) : null;
    return $d && (int)$d['session_v'] === (int)$t['v'] ? $d : null;
}
function donor_required()
{
    $d = donor_current();
    if (!$d) throw new HttpError(401, 'سجّل الدخول أولًا');
    return $d;
}

/** Marks a guest's donation with a key kept in their browser, for donor_link(). Returns what is stored with the donation. */
function donor_guest_key()
{
    $k = $_COOKIE[EID_GUEST_COOKIE] ?? '';
    if (!is_string($k) || !preg_match('/^[0-9a-f]{32}$/', $k)) $k = bin2hex(random_bytes(16));
    donor_cookie(EID_GUEST_COOKIE, $k, EID_GUEST_TTL);
    return hash('sha256', $k);
}

/**
 * Adds earlier guest donations to the account, only when they are surely this donor's:
 * the same e-mail, once the donor has proved it is theirs; or the same phone or e-mail typed today in this same browser.
 */
function donor_link(array $d)
{
    if ($d['verified_at'] !== null) q("UPDATE donations SET donor_id = ? WHERE donor_id IS NULL AND email <> '' AND LOWER(email) = ?", [(int)$d['id'], $d['email']]);
    $k = $_COOKIE[EID_GUEST_COOKIE] ?? '';
    if (is_string($k) && preg_match('/^[0-9a-f]{32}$/', $k)) {
        q('UPDATE donations SET donor_id = ? WHERE donor_id IS NULL AND guest_key = ? AND created_at > ? AND (phone = ? OR LOWER(email) = ?)',
            [(int)$d['id'], hash('sha256', $k), gmdate('c', time() - EID_GUEST_TTL), $d['phone'], $d['email']]);
    }
}

// ── checks ──────────────────────────────────────────────────────────────────
/** Counts tries in the last 15 minutes. The key never equals a plain IP, so donors can't lock the admin login. */
function donor_tries($kind, $who) { return (int)q('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND attempted_at > ?', [donor_try_key($kind, $who), time() - 900])[0]['n']; }
function donor_try($kind, $who)
{
    q('DELETE FROM login_attempts WHERE attempted_at < ?', [time() - 900]);
    record_failure(donor_try_key($kind, $who));
}
function donor_try_key($kind, $who) { return "$kind:" . substr(hash('sha256', $who . app_secret()), 0, 40); }
function donor_limit($kind, $who, $max)
{
    if (donor_tries($kind, $who) >= $max) throw new HttpError(429, 'محاولات كثيرة، حاول بعد 15 دقيقة');
    donor_try($kind, $who);
}

function donor_email($v)
{
    $e = strtolower(trim(str($v, 200)));
    if (strlen($e) > 190 || !filter_var($e, FILTER_VALIDATE_EMAIL)) throw new HttpError(400, 'راجع البريد الإلكتروني');
    return $e;
}
function donor_password($v)
{
    $p = str($v, 200);
    if (slen($p) < 8) throw new HttpError(400, 'كلمة المرور 8 أحرف على الأقل');
    return password_hash($p, PASSWORD_DEFAULT);
}

// ── e-mail ──────────────────────────────────────────────────────────────────
function donor_mail($to, $lang, $path, array $ar, array $en)
{
    list($subject, $body, $button) = $lang === 'en' ? $en : $ar;
    $host = $_SERVER['HTTP_HOST'] ?? '';
    if (!preg_match('/^[A-Za-z0-9.\-]+(:\d+)?$/', $host)) return false; // the link carries a secret: never build it on an odd host
    $link = "https://$host$path";
    $site = (array)get_setting('site', []);
    $name = (array)($site['site_name'] ?? []);
    $org = trim((string)($name[$lang] ?? '')) ?: (trim((string)($name['ar'] ?? '')) ?: 'مؤسسة عيد الخيرية');
    $h = function ($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); };
    $dir = $lang === 'en' ? 'ltr' : 'rtl';
    $html = "<!doctype html><html lang=\"$lang\" dir=\"$dir\"><head><meta charset=\"utf-8\"></head><body style=\"margin:0;padding:24px 12px;background:#F4F2EE;font-family:Tahoma,Arial,sans-serif\">"
        . "<table role=\"presentation\" dir=\"$dir\" align=\"center\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;margin:0 auto;background:#fff;border-top:5px solid #8A0047\">"
        . "<tr><td align=\"center\" style=\"padding:26px 24px 8px\"><img src=\"https://$host/logo-email.png\" width=\"180\" alt=\"" . $h($org) . '" style="display:block;height:auto;border:0"></td></tr>'
        . '<tr><td align="center" style="padding:8px 24px;color:#003049;font-size:22px;font-weight:bold">' . $h($subject) . '</td></tr>'
        . '<tr><td align="center" style="padding:4px 28px 12px;color:#5A5450;font-size:15px;line-height:1.8">' . $h($body) . '</td></tr>'
        . '<tr><td align="center" style="padding:14px 28px 30px"><a href="' . $h($link) . '" style="display:inline-block;background:#8A0047;color:#fff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 30px;border-radius:26px">' . $h($button) . '</a></td></tr></table></body></html>';
    $text = "$subject\n\n$body\n\n$button:\n$link\n\n$org\n";

    $from = trim((string)(receipt_settings()['from_email'] ?? ''));
    $reply = is_string($site['email'] ?? null) ? trim($site['email']) : '';
    if (function_exists('eid_mail')) return eid_mail($to, $from, $org, $reply, $subject, $text, $html); // the site's mailbox, once it exists
    if (!function_exists('mail')) return false;
    if (!filter_var($from, FILTER_VALIDATE_EMAIL)) $from = 'noreply@' . preg_replace('/:\d+$/', '', $host);
    $b64 = function ($s) { return '=?UTF-8?B?' . base64_encode($s) . '?='; };
    $mark = 'eid-' . bin2hex(random_bytes(12));
    $msg = '';
    foreach (['text/plain' => $text, 'text/html' => $html] as $type => $part) {
        $msg .= "--$mark\r\nContent-Type: $type; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($part));
    }
    $headers = implode("\r\n", array_filter(['MIME-Version: 1.0', 'From: ' . $b64($org) . " <$from>",
        filter_var($reply, FILTER_VALIDATE_EMAIL) ? "Reply-To: $reply" : '', "Content-Type: multipart/alternative; boundary=\"$mark\""]));
    return @mail($to, $b64($subject), "$msg--$mark--\r\n", $headers, '-f' . escapeshellarg($from)) || @mail($to, $b64($subject), "$msg--$mark--\r\n", $headers); // some hosts refuse -f
}

// The links keep their token after a "#", so it never reaches server logs or other sites.
function donor_mail_verify(array $d, $lang)
{
    $t = donor_sign('verify', ['id' => (int)$d['id'], 'e' => $d['email']], 7 * 86400);
    return donor_mail($d['email'], $lang, "/account#verify=$t",
        ['تأكيد البريد الإلكتروني', 'اضغط على الزر لتأكيد بريدك، وستظهر في حسابك كل تبرعاتك السابقة المسجلة بهذا البريد. إن لم تنشئ هذا الحساب فتجاهل الرسالة.', 'تأكيد البريد'],
        ['Confirm your email', 'Press the button to confirm your email. Earlier donations made with it will then appear in your account. If you did not create this account, ignore this message.', 'Confirm email']);
}
/** Changes with the password, so a reset link works once. */
function donor_reset_mark(array $d) { return substr(hash('sha256', $d['password_hash'] . $d['email']), 0, 24); }
function donor_mail_reset(array $d, $lang)
{
    $t = donor_sign('reset', ['id' => (int)$d['id'], 'm' => donor_reset_mark($d)], 3600);
    return donor_mail($d['email'], $lang, "/account#reset=$t",
        ['كلمة مرور جديدة', 'اضغط على الزر لاختيار كلمة مرور جديدة لحسابك. الرابط صالح لمدة ساعة واحدة. إن لم تطلب ذلك فتجاهل الرسالة.', 'اختيار كلمة مرور جديدة'],
        ['Choose a new password', 'Press the button to choose a new password for your account. The link works for one hour. If you did not ask for this, ignore this message.', 'Choose a new password']);
}

// ── what the donor sees ─────────────────────────────────────────────────────
function donor_row(array $d)
{
    return ['first_name' => $d['first_name'], 'last_name' => $d['last_name'], 'phone' => $d['phone'], 'email' => $d['email'], 'verified' => $d['verified_at'] !== null];
}

/** The account's donations, newest first. Sandbox ones show only in a browser with testing on, instead of the real ones. */
function donor_donations(array $d)
{
    $test = pay_enabled() && pay_config()['mode'] !== 'live' ? 1 : 0;
    $rows = q("SELECT * FROM donations WHERE donor_id = ? AND is_test = ? AND (status IN ('paid', 'refunded', 'review') OR (status = 'pending' AND payment_id <> '' AND created_at > ?))
        ORDER BY COALESCE(paid_at, created_at) DESC, id DESC", [(int)$d['id'], $test, gmdate('c', time() - 3 * 86400)]);
    $open = []; // projects that still take donations
    foreach (q("SELECT i.id FROM section_items i JOIN sections s ON s.id = i.section_id WHERE i.is_visible = 1 AND s.is_visible = 1 AND s.type IN (" . EID_PROJECT_TYPES . ')') as $i) $open[(int)$i['id']] = true;
    return array_map(function ($r) use ($open) {
        $c = jparse($r['content']);
        $status = $r['status'] === 'review' ? 'pending' : $r['status'];
        return ['ref' => $r['ref'], 'status' => $status, 'test' => (bool)(int)$r['is_test'], 'amount' => (float)$r['amount'], 'date' => $r['paid_at'] ?: $r['created_at'],
            'items' => array_map(function ($i) use ($open) {
                return ['name' => $i['name'], 'amount' => (float)$i['amount'], 'campaign' => ctype_digit((string)$i['id']) && isset($open[(int)$i['id']]) ? (int)$i['id'] : null];
            }, $c['items'] ?? []),
            'receipt_no' => $r['receipt_no'], 'gift_to' => $c['gift']['to'] ?? '', 'gift_card' => $r['status'] === 'paid' ? ($c['gift']['card'] ?? '') : '',
            'payment_id' => $r['status'] === 'pending' ? $r['payment_id'] : null];
    }, $rows);
}

/** The answer of every call that signs in or changes the account. */
function donor_answer(array $d)
{
    donor_link($d);
    receipts_issue_missing();
    return ['donor' => donor_row($d), 'donations' => donor_donations($d)];
}

// ── routes ──────────────────────────────────────────────────────────────────
route('GET', '/api/account', function () {
    $menu = array_map('menu_row', q('SELECT * FROM menu_items WHERE is_visible = 1'));
    $d = donor_current();
    return ['settings' => (object)get_setting('site', []), 'menu' => build_tree($menu), 'account' => $d ? donor_answer($d) : ['donor' => null, 'donations' => []]];
});

route('POST', '/api/account/register', function ($ctx) {
    $b = $ctx['body'];
    $f = [pay_name($b['first_name'] ?? '', 'الاسم الأول'), pay_name($b['last_name'] ?? '', 'اسم العائلة'), pay_phone($b['phone'] ?? ''), donor_email($b['email'] ?? '')];
    donor_limit('new', $ctx['ip'], 20);
    $hash = donor_password($b['password'] ?? '');
    $taken = new HttpError(409, 'هذا البريد له حساب بالفعل. سجّل الدخول، أو اضغط «نسيت كلمة المرور».');
    if (q('SELECT id FROM donors WHERE email = ?', [$f[3]])) throw $taken;
    try {
        $id = q('INSERT INTO donors (first_name, last_name, phone, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)', array_merge($f, [$hash, gmdate('c')]))['insertId'];
    } catch (PDOException $e) {
        if (q('SELECT id FROM donors WHERE email = ?', [$f[3]])) throw $taken; // pressed twice
        throw $e;
    }
    $d = donor_by_id($id);
    donor_try('mail', $d['email']);
    $sent = donor_mail_verify($d, ($b['lang'] ?? '') === 'en' ? 'en' : 'ar');
    donor_sign_in($d);
    return donor_answer($d) + ['mail_sent' => $sent];
});

route('POST', '/api/account/login', function ($ctx) {
    $email = strtolower(trim(str($ctx['body']['email'] ?? '', 200)));
    $pair = $email . '|' . $ctx['ip'];
    if (donor_tries('in', $pair) >= 10 || donor_tries('in', $ctx['ip']) >= 60) throw new HttpError(429, 'محاولات كثيرة، حاول بعد 15 دقيقة');
    $d = q('SELECT * FROM donors WHERE email = ?', [$email])[0] ?? null;
    if (!$d || !password_verify(str($ctx['body']['password'] ?? '', 200), $d['password_hash'])) {
        donor_try('in', $pair);
        donor_try('in', $ctx['ip']);
        throw new HttpError(401, 'البريد الإلكتروني أو كلمة المرور غير صحيحة');
    }
    clear_failures(donor_try_key('in', $pair));
    donor_sign_in($d);
    return donor_answer($d);
});

route('POST', '/api/account/logout', function () {
    donor_cookie(EID_DONOR_COOKIE, '', 0);
    donor_cookie(EID_GUEST_COOKIE, '', 0); // the next person on this device starts clean
    return ['ok' => true];
});

route('PUT', '/api/account', function ($ctx) {
    $d = donor_required();
    $b = $ctx['body'];
    $email = donor_email($b['email'] ?? '');
    $f = [pay_name($b['first_name'] ?? '', 'الاسم الأول'), pay_name($b['last_name'] ?? '', 'اسم العائلة'), pay_phone($b['phone'] ?? '')];
    if ($email !== $d['email']) { // the e-mail opens the account, so changing it needs the password and a new confirmation
        donor_limit('pw', (string)$d['id'], 10);
        if (!password_verify(str($b['password'] ?? '', 200), $d['password_hash'])) throw new HttpError(400, 'اكتب كلمة المرور الحالية لتغيير البريد الإلكتروني');
        if (q('SELECT id FROM donors WHERE email = ? AND id <> ?', [$email, (int)$d['id']])) throw new HttpError(409, 'هذا البريد مستخدم في حساب آخر');
        donor_limit('mail', $email, 3);
        q('UPDATE donors SET email = ?, verified_at = NULL WHERE id = ?', [$email, (int)$d['id']]);
    }
    q('UPDATE donors SET first_name = ?, last_name = ?, phone = ? WHERE id = ?', array_merge($f, [(int)$d['id']]));
    $new = donor_by_id($d['id']);
    if ($email !== $d['email']) donor_mail_verify($new, ($b['lang'] ?? '') === 'en' ? 'en' : 'ar');
    return donor_answer($new);
});

/** Saves a new password and signs out every other device. */
function donor_set_password(array $d, $hash)
{
    q('UPDATE donors SET password_hash = ?, session_v = session_v + 1 WHERE id = ?', [$hash, (int)$d['id']]);
    $d = donor_by_id($d['id']);
    donor_sign_in($d);
    return $d;
}
route('PUT', '/api/account/password', function ($ctx) {
    $d = donor_required();
    donor_limit('pw', (string)$d['id'], 10);
    if (!password_verify(str($ctx['body']['current'] ?? '', 200), $d['password_hash'])) throw new HttpError(400, 'كلمة المرور الحالية غير صحيحة');
    donor_set_password($d, donor_password($ctx['body']['password'] ?? ''));
    return ['ok' => true];
});

route('POST', '/api/account/forgot', function ($ctx) {
    $email = donor_email($ctx['body']['email'] ?? '');
    donor_limit('ask', $ctx['ip'], 20);
    donor_limit('mail', $email, 3);
    $d = q('SELECT * FROM donors WHERE email = ?', [$email])[0] ?? null;
    if ($d) donor_mail_reset($d, ($ctx['body']['lang'] ?? '') === 'en' ? 'en' : 'ar');
    return ['ok' => true]; // the same answer whether the account exists or not
});
route('POST', '/api/account/reset', function ($ctx) {
    $t = donor_unsign('reset', $ctx['body']['token'] ?? '');
    $d = $t ? donor_by_id($t['id']) : null;
    if (!$d || !hash_equals(donor_reset_mark($d), (string)$t['m'])) throw new HttpError(400, 'الرابط انتهت صلاحيته. اطلب رابطًا جديدًا.');
    $hash = donor_password($ctx['body']['password'] ?? '');
    q('UPDATE donors SET verified_at = ? WHERE id = ? AND verified_at IS NULL', [gmdate('c'), (int)$d['id']]); // the link came by e-mail
    return donor_answer(donor_set_password($d, $hash));
});

route('POST', '/api/account/verify/send', function ($ctx) {
    $d = donor_required();
    if ($d['verified_at'] === null) {
        donor_limit('mail', $d['email'], 3);
        if (!donor_mail_verify($d, ($ctx['body']['lang'] ?? '') === 'en' ? 'en' : 'ar')) throw new HttpError(502, 'تعذر إرسال البريد الآن، حاول بعد قليل');
    }
    return ['ok' => true];
});
// Needs the account's own sign-in as well: otherwise someone could open an account with another person's e-mail and
// get their donations once that person presses the link.
route('POST', '/api/account/verify', function ($ctx) {
    $t = donor_unsign('verify', $ctx['body']['token'] ?? '');
    if (!$t) throw new HttpError(400, 'الرابط انتهت صلاحيته. اطلب رابطًا جديدًا.');
    $d = donor_required();
    if ((int)$t['id'] !== (int)$d['id'] || $t['e'] !== $d['email']) throw new HttpError(400, 'هذا الرابط يخص حسابًا أو بريدًا آخر');
    q('UPDATE donors SET verified_at = ? WHERE id = ? AND verified_at IS NULL', [gmdate('c'), (int)$d['id']]);
    return donor_answer(donor_by_id($d['id']));
});
