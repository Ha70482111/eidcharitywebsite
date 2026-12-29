<?php
// Donation receipts (سندات القبض). Every paid donation gets the next number of its series, once and for good:
// EID-<year>-000001… for real payments and TEST-000001… for sandbox ones, so testing never uses up real numbers.
// The donor opens the receipt at /pay/receipt?ref=<donation ref>; the random ref is what gives access to it.

const EID_RECEIPT_MAX_MAILS = 5; // per donation, for donors; the admin has no limit
const EID_QATAR_TIME = 10800; // UTC+3 all year

/** Takes the next number and gives it to the donation in one transaction, so numbers never repeat or skip. */
function receipt_issue(array $d)
{
    $test = (bool)(int)$d['is_test'];
    $paid = strtotime((string)$d['paid_at']) ?: time();
    $series = $test ? 'TEST' : 'EID-' . gmdate('Y', $paid + EID_QATAR_TIME);
    if (!q('SELECT series FROM receipt_series WHERE series = ?', [$series])) {
        try {
            q('INSERT INTO receipt_series (series, last_no) VALUES (?, 0)', [$series]);
        } catch (PDOException $e) { /* another request has just added it */ }
    }
    $pdo = db();
    $pdo->beginTransaction();
    try {
        q('UPDATE receipt_series SET last_no = last_no + 1 WHERE series = ?', [$series]); // locks the series until commit
        $n = (int)q('SELECT last_no FROM receipt_series WHERE series = ?', [$series])[0]['last_no'];
        $r = q('UPDATE donations SET receipt_no = ? WHERE id = ? AND receipt_no IS NULL', [sprintf('%s-%06d', $series, $n), (int)$d['id']]);
        if ($r['affectedRows'] === 1) $pdo->commit();
        else $pdo->rollBack(); // it got its number meanwhile: this one stays free
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

/** Numbers every paid donation that has none yet (also those paid before receipts existed), oldest payment first. */
function receipts_issue_missing()
{
    foreach (q("SELECT * FROM donations WHERE status = 'paid' AND receipt_no IS NULL ORDER BY paid_at, id LIMIT 500") as $d) receipt_issue($d);
}

/** Called once, when a donation turns paid. A problem here must never undo or hide the payment. */
function receipt_on_paid($id)
{
    try {
        receipts_issue_missing();
        $d = q('SELECT * FROM donations WHERE id = ?', [(int)$id])[0];
        if ($d['email'] !== '') receipt_mail($d, $d['email']);
        $copy = trim((string)(receipt_settings()['copy_email'] ?? ''));
        if ($copy !== '' && !(int)$d['is_test']) receipt_send($d, $copy);
    } catch (Throwable $e) {
        error_log('[eid] receipt: ' . $e->getMessage());
    }
}

function receipt_settings() { return (array)get_setting('receipt', []); }

// ── amount in words ─────────────────────────────────────────────────────────
/** 1–999 in Arabic, for a masculine noun. $joined: the noun follows directly (مائتا ريال). */
function words_ar_999($n, $joined = false)
{
    $ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر',
        'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
    $tens = [2 => 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
    $hundreds = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
    $h = intdiv($n, 100);
    $r = $n % 100;
    $p = [];
    if ($h) $p[] = $h === 2 && !$r && $joined ? 'مائتا' : $hundreds[$h];
    if ($r && $r < 20) $p[] = $ones[$r];
    elseif ($r) $p[] = ($r % 10 ? $ones[$r % 10] . ' و' : '') . $tens[intdiv($r, 10)];
    return implode(' و', $p);
}
/** A count with its noun: $one (ريال قطري), $two (ريالان قطريان), $few (3–10), $many (11–99). */
function words_ar_count($n, $one, $two, $few, $many)
{
    if ($n === 1) return "$one واحد";
    if ($n === 2) return $two;
    $m = intdiv($n, 1000000);
    $t = intdiv($n, 1000) % 1000;
    $r = $n % 1000;
    $p = [];
    if ($m) $p[] = $m === 1 ? 'مليون' : words_ar_999($m) . ' مليون';
    if ($t === 1) $p[] = 'ألف';
    elseif ($t === 2) $p[] = $r ? 'ألفان' : 'ألفا';
    elseif ($t) $p[] = words_ar_999($t, true) . ' ' . ($t % 100 >= 3 && $t % 100 <= 10 ? 'آلاف' : ($t % 100 > 10 ? ($r ? 'ألفًا' : 'ألف') : 'ألف'));
    if ($r) $p[] = words_ar_999($r, true);
    $l = $n % 100;
    return implode(' و', $p) . ' ' . ($l >= 3 && $l <= 10 ? $few : ($l > 10 ? $many : $one));
}
function words_en($n)
{
    $ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen',
        'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    $tens = [2 => 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    foreach ([1000000 => 'million', 1000 => 'thousand', 100 => 'hundred'] as $size => $name) {
        if ($n >= $size) return words_en(intdiv($n, $size)) . " $name" . ($n % $size ? ' ' . words_en($n % $size) : '');
    }
    return $n < 20 ? $ones[$n] : $tens[intdiv($n, 10)] . ($n % 10 ? '-' . $ones[$n % 10] : '');
}
function amount_words($amount)
{
    $cents = (int)round((float)$amount * 100);
    $qar = intdiv($cents, 100);
    $dir = $cents % 100;
    $ar = [];
    $en = [];
    if ($qar) {
        $ar[] = words_ar_count($qar, 'ريال قطري', 'ريالان قطريان', 'ريالات قطرية', 'ريالًا قطريًا');
        $en[] = words_en($qar) . ' Qatari ' . ($qar === 1 ? 'riyal' : 'riyals');
    }
    if ($dir) {
        $ar[] = words_ar_count($dir, 'درهم', 'درهمان', 'دراهم', 'درهمًا');
        $en[] = words_en($dir) . ' ' . ($dir === 1 ? 'dirham' : 'dirhams');
    }
    return ['ar' => 'فقط ' . implode(' و', $ar) . ' لا غير', 'en' => ucfirst(implode(' and ', $en)) . ' only'];
}

// ── the receipt and its e-mail ──────────────────────────────────────────────
/** What the receipt shows. No phone or e-mail: the link may be forwarded. */
function receipt_data(array $d)
{
    $c = jparse($d['content']);
    $s = receipt_settings();
    return ['no' => $d['receipt_no'], 'ref' => $d['ref'], 'status' => $d['status'], 'test' => (bool)(int)$d['is_test'], 'date' => $d['paid_at'], 'name' => $d['name'],
        'amount' => (float)$d['amount'], 'words' => amount_words($d['amount']), 'items' => $c['items'] ?? [], 'gift_to' => $c['gift']['to'] ?? '',
        'card_type' => $d['card_type'], 'signer' => (object)($s['signer'] ?? []), 'stamp' => (string)($s['stamp'] ?? ''), 'note' => (object)($s['note'] ?? [])];
}

/** The donation behind a receipt link, numbered; refunded ones stay available and say so. */
function receipt_donation($ref)
{
    $d = donation_by('ref', str($ref, 40));
    if ($d && $d['status'] === 'paid' && $d['receipt_no'] === null) {
        receipts_issue_missing();
        $d = donation_by('ref', $d['ref']);
    }
    if (!$d || $d['receipt_no'] === null || !in_array($d['status'], ['paid', 'refunded'], true)) throw new HttpError(404, 'سند القبض غير موجود');
    return $d;
}

/** Sends the receipt to the donor and records it; $limit caps how often donors can ask. Returns whether it was handed to the mail server. */
function receipt_mail(array $d, $to, $limit = EID_RECEIPT_MAX_MAILS)
{
    $r = q('UPDATE donations SET receipt_mails = receipt_mails + 1 WHERE id = ?' . ($limit ? ' AND receipt_mails < ' . (int)$limit : ''), [(int)$d['id']]);
    if (!$r['affectedRows']) throw new HttpError(429, 'تم إرسال السند أكثر من مرة. احفظه من زر الطباعة أو تواصل معنا.');
    if (!receipt_send($d, $to)) return false;
    q('UPDATE donations SET receipt_mailed_at = ? WHERE id = ?', [gmdate('c'), (int)$d['id']]);
    return true;
}

function receipt_send(array $d, $to)
{
    if (!filter_var($to, FILTER_VALIDATE_EMAIL) || !function_exists('mail')) return false;
    $r = receipt_data($d);
    $en = (jparse($d['content'])['lang'] ?? 'ar') === 'en';
    $L = function ($ar, $enText) use ($en) { return $en ? $enText : $ar; };
    $site = (array)get_setting('site', []);
    $pick = function ($v) use ($en) { return trim((string)(is_array($v) ? (($en ? ($v['en'] ?? '') : '') ?: ($v['ar'] ?? '')) : $v)); };
    $org = $pick($site['site_name'] ?? '') ?: $L('مؤسسة عيد الخيرية', 'Eid Charity');
    $host = preg_replace('/[^A-Za-z0-9.:\-]/', '', $_SERVER['HTTP_HOST'] ?? '') ?: 'localhost';
    $domain = preg_replace('/:\d+$/', '', $host);
    $link = "https://$host/pay/receipt?ref=" . $r['ref'];
    $date = gmdate('Y/m/d', (strtotime((string)$r['date']) ?: time()) + EID_QATAR_TIME);
    $money = function ($v) { return number_format((float)$v, 2) . ' QAR'; };
    $rows = [[$L('رقم السند', 'Receipt no.'), $r['no']], [$L('التاريخ', 'Date'), $date], [$L('استلمنا من', 'Received from'), $r['name']]];
    foreach ($r['items'] as $i) $rows[] = [(string)$i['name'], $money($i['amount'])];
    if ($r['gift_to'] !== '') $rows[] = [$L('إهداء إلى', 'A gift to'), $r['gift_to']];
    $rows[] = [$L('الإجمالي', 'Total'), $money($r['amount'])];
    $rows[] = [$L('المبلغ كتابة', 'In words'), $r['words'][$en ? 'en' : 'ar']];
    $rows[] = [$L('الرقم المرجعي', 'Reference'), $r['ref']];
    $flag = $r['test'] ? $L('سند تجريبي: لم يُدفع أي مبلغ حقيقي.', 'Test receipt: no real money was paid.')
        : ($r['status'] === 'refunded' ? $L('تم رد مبلغ هذا التبرع.', 'This donation was refunded.') : '');
    $thanks = $L('تقبّل الله منك وجزاك خيرًا. وصلنا تبرعك، وهذا سند القبض الخاص به.', 'Thank you. We have received your donation, and this is its receipt.');
    $button = $L('عرض السند وطباعته', 'View and print the receipt');
    $contact = implode(' | ', array_filter([$pick($site['phone'] ?? ''), $pick($site['email'] ?? ''), $pick($site['address'] ?? '')]));

    $text = "$thanks\n\n" . ($flag !== '' ? "$flag\n\n" : '');
    foreach ($rows as [$k, $v]) $text .= "$k: $v\n";
    $text .= "\n$button:\n$link\n\n$org\n$contact\n";

    $h = function ($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); };
    $dir = $en ? 'ltr' : 'rtl';
    $start = $en ? 'left' : 'right';
    $end = $en ? 'right' : 'left';
    $trs = '';
    foreach ($rows as [$k, $v]) {
        $total = $k === $L('الإجمالي', 'Total');
        $trs .= "<tr><td style=\"padding:10px 0;border-bottom:1px solid #EAE7E2;color:#5A5450;font-size:14px;text-align:$start\">" . $h($k) . '</td>'
            . "<td style=\"padding:10px 0;border-bottom:1px solid #EAE7E2;color:" . ($total ? '#8A0047' : '#003049') . ';font-weight:bold;font-size:' . ($total ? 20 : 14)
            . "px;text-align:$end\"><bdi>" . $h($v) . '</bdi></td></tr>';
    }
    $html = "<!doctype html><html lang=\"" . ($en ? 'en' : 'ar') . "\" dir=\"$dir\"><head><meta charset=\"utf-8\"></head>"
        . "<body style=\"margin:0;padding:24px 12px;background:#F4F2EE;font-family:Tahoma,Arial,sans-serif\" dir=\"$dir\">"
        . "<table role=\"presentation\" dir=\"$dir\" align=\"center\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;margin:0 auto;background:#fff;border-top:5px solid #8A0047\">"
        . "<tr><td align=\"center\" style=\"padding:26px 24px 8px\"><img src=\"https://$host/logo-email.png\" width=\"180\" alt=\"" . $h($org) . '" style="display:block;height:auto;border:0"></td></tr>'
        . '<tr><td align="center" style="padding:8px 24px;color:#003049;font-size:22px;font-weight:bold">' . $L('سند قبض', 'Donation receipt') . '</td></tr>'
        . "<tr><td style=\"padding:4px 28px 12px;color:#5A5450;font-size:15px;line-height:1.8;text-align:$start\">" . $h($thanks) . '</td></tr>'
        . ($flag !== '' ? '<tr><td style="padding:0 28px 12px"><div style="background:#FBF6EA;border:1px solid #E3D3A8;color:#5E4A14;padding:10px 14px;font-size:14px;font-weight:bold">' . $h($flag) . '</div></td></tr>' : '')
        . "<tr><td style=\"padding:0 28px\"><table role=\"presentation\" dir=\"$dir\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\">$trs</table></td></tr>"
        . '<tr><td align="center" style="padding:26px 28px"><a href="' . $h($link) . '" style="display:inline-block;background:#8A0047;color:#fff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 30px;border-radius:26px">' . $button . '</a></td></tr>'
        . '<tr><td align="center" style="background:#003049;color:#fff;padding:16px 24px;font-size:13px;line-height:1.8"><b>' . $h($org) . '</b><br><bdi>' . $h($contact) . '</bdi></td></tr></table></body></html>';

    $b64 = function ($s) { return '=?UTF-8?B?' . base64_encode($s) . '?='; };
    $from = trim((string)(receipt_settings()['from_email'] ?? ''));
    if (!filter_var($from, FILTER_VALIDATE_EMAIL)) $from = "noreply@$domain";
    $reply = $pick($site['email'] ?? '');
    $mark = 'eid-' . bin2hex(random_bytes(12));
    $part = function ($type, $body) use ($mark) {
        return "--$mark\r\nContent-Type: $type; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($body));
    };
    $headers = implode("\r\n", array_filter(['MIME-Version: 1.0', 'From: ' . $b64($org) . " <$from>",
        filter_var($reply, FILTER_VALIDATE_EMAIL) ? "Reply-To: $reply" : '', "Content-Type: multipart/alternative; boundary=\"$mark\""]));
    $subject = $b64($L('سند قبض رقم ', 'Donation receipt ') . $r['no']);
    $body = $part('text/plain', $text) . $part('text/html', $html) . "--$mark--\r\n";
    $ok = @mail($to, $subject, $body, $headers, '-f' . escapeshellarg($from)) || @mail($to, $subject, $body, $headers); // some hosts refuse -f
    if (!$ok) error_log('[eid] the mail server refused the receipt ' . $r['no']);
    return $ok;
}

// ── routes ──────────────────────────────────────────────────────────────────
route('GET', '/api/pay/receipt', function () {
    return ['settings' => (object)get_setting('site', []), 'receipt' => receipt_data(receipt_donation($_GET['ref'] ?? ''))];
});

route('POST', '/api/pay/receipt/email', function ($ctx) {
    $d = receipt_donation($ctx['body']['ref'] ?? '');
    $to = trim(str($ctx['body']['email'] ?? '', 200));
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) throw new HttpError(400, 'راجع البريد الإلكتروني');
    if (!receipt_mail($d, $to)) throw new HttpError(502, 'تعذر إرسال البريد الآن، يمكنك طباعة السند أو حفظه');
    if ($d['email'] === '') q("UPDATE donations SET email = ? WHERE id = ? AND email = ''", [$to, (int)$d['id']]);
    return ['ok' => true];
});

route('POST', '/api/admin/donations/:id/receipt', function ($ctx) {
    $id = intv($ctx['params']['id']);
    $d = receipt_donation(must_find('donations', $id, 'التبرع')['ref']);
    $to = trim(str($ctx['body']['email'] ?? '', 200)) ?: $d['email'];
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) throw new HttpError(400, 'راجع البريد الإلكتروني');
    if (!receipt_mail($d, $to, 0)) throw new HttpError(502, 'سيرفر البريد رفض الإرسال. راجع إعدادات البريد في cPanel.');
    return donation_row(must_find('donations', $id, 'التبرع'));
});

route('PUT', '/api/admin/receipt-settings', function ($ctx) {
    $b = objv($ctx['body'], 'settings');
    foreach (['from_email', 'copy_email'] as $k) {
        $b[$k] = trim(str($b[$k] ?? '', 200));
        if ($b[$k] !== '' && !filter_var($b[$k], FILTER_VALIDATE_EMAIL)) throw new HttpError(400, 'راجع البريد الإلكتروني في إعدادات السند');
    }
    set_setting('receipt', array_intersect_key($b, array_flip(['signer', 'stamp', 'note', 'from_email', 'copy_email'])));
    return (object)receipt_settings();
});
