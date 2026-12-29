<?php
// Donation reports for /admin#/donations: totals and charts, the filtered payments table, and the projects table.
// A donation counts on the day it was paid, or the day it was tried if it never was; days are Qatar days.
// "Collected" is what is paid now: refunded payments and those under review are left out. Test payments never mix with real ones.

const EID_REPORT_DATE = 'COALESCE(paid_at, created_at)';
const EID_REPORT_PAGE = 25;
const EID_REPORT_EXPORT = 20000;

/** A YYYY-MM-DD day from the query string, or '' if none was given. */
function report_day($k)
{
    $v = trim(str($_GET[$k] ?? '', 10));
    if ($v === '') return '';
    if (!preg_match('/^(\d{4})-(\d\d)-(\d\d)$/', $v, $m) || !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) throw new HttpError(400, 'التاريخ غير صالح');
    return $v;
}
function report_add_days($day, $n) { return gmdate('Y-m-d', strtotime("$day 00:00:00 UTC") + $n * 86400); }
/** When a Qatar day starts, comparable as text with the stored UTC times. */
function report_utc($day) { return gmdate('Y-m-d\TH:i:s', strtotime("$day 00:00:00 UTC") - EID_QATAR_TIME); }
/** A stored UTC time as a Qatar clock, to be read with gmdate(). */
function report_clock($iso) { return (int)strtotime((string)$iso) + EID_QATAR_TIME; }
function report_cents($v) { return (int)round((float)$v * 100); }
function report_test() { return ($_GET['test'] ?? '') === '1' ? 1 : 0; }

/** [from, to] as given; both optional. */
function report_range()
{
    $from = report_day('from');
    $to = report_day('to');
    if ($from !== '' && $to !== '' && $from > $to) throw new HttpError(400, 'تاريخ البداية بعد تاريخ النهاية');
    return [$from, $to];
}

/** SQL conditions for a period: [where, params]. */
function report_where($from, $to)
{
    $w = ['is_test = ?'];
    $p = [report_test()];
    if ($from !== '') { $w[] = EID_REPORT_DATE . ' >= ?'; $p[] = report_utc($from); }
    if ($to !== '') { $w[] = EID_REPORT_DATE . ' < ?'; $p[] = report_utc(report_add_days($to, 1)); }
    return [implode(' AND ', $w), $p];
}

/** Count and amount for each status. */
function report_statuses($where, array $params)
{
    $out = [];
    foreach (q("SELECT status, COUNT(*) AS n, COALESCE(SUM(amount), 0) AS t FROM donations WHERE $where GROUP BY status", $params) as $r) {
        $out[$r['status']] = ['count' => (int)$r['n'], 'amount' => (float)$r['t']];
    }
    return (object)$out;
}

/** The days or months of the chart, all at zero: ['2026-12-01' => …] or ['2026-12' => …]. */
function report_buckets($from, $to, $byDay)
{
    $out = [];
    if ($byDay) {
        for ($d = $from; $d <= $to; $d = report_add_days($d, 1)) $out[$d] = ['cents' => 0, 'count' => 0];
        return $out;
    }
    [$y, $m] = array_map('intval', explode('-', $from));
    for (; ($k = sprintf('%04d-%02d', $y, $m)) <= substr($to, 0, 7); $m === 12 ? [$y, $m] = [$y + 1, 1] : $m++) $out[$k] = ['cents' => 0, 'count' => 0];
    return $out;
}

function report_gateway()
{
    $c = pay_config();
    return ['state' => $c['state'], 'mode' => $c['mode']];
}

/** Adds one paid amount to a group of totals. */
function report_add(array &$group, $key, $cents, array $extra = [])
{
    if (!isset($group[$key])) $group[$key] = $extra + ['cents' => 0, 'count' => 0];
    $group[$key]['cents'] += $cents;
    $group[$key]['count']++;
}
/** Totals ready to send, biggest amount first unless the order is fixed. */
function report_out(array $group, $sort = true)
{
    $out = [];
    foreach ($group as $k => $g) {
        $g['amount'] = $g['cents'] / 100;
        unset($g['cents']);
        $out[] = ['key' => (string)$k] + $g;
    }
    if ($sort) usort($out, function ($a, $b) { return [$b['amount'], $b['count']] <=> [$a['amount'], $a['count']]; });
    return $out;
}

route('GET', '/api/admin/donations/report', function () {
    eid_ensure_schema();
    [$from, $to] = report_range();
    $today = gmdate('Y-m-d', time() + EID_QATAR_TIME);
    $all = $from === '';
    if ($to === '') $to = max($today, $from);
    if ($all) {
        $first = q('SELECT MIN(' . EID_REPORT_DATE . ') AS d FROM donations WHERE is_test = ?', [report_test()])[0]['d'];
        $from = $first ? min($to, gmdate('Y-m-d', report_clock($first))) : $to;
    }
    $days = (int)round((strtotime("$to UTC") - strtotime("$from UTC")) / 86400) + 1;
    if ($days > 36600) throw new HttpError(400, 'الفترة طويلة جدًا');
    [$where, $params] = report_where($from, $to);

    $byDay = $days <= 62;
    $series = report_buckets($from, $to, $byDay);
    $hours = array_fill(0, 24, ['cents' => 0, 'count' => 0]);
    $weekdays = array_fill(0, 7, ['cents' => 0, 'count' => 0]); // 0 = Sunday
    $sizes = array_fill_keys(['0', '50', '100', '500', '1000', '5000'], ['cents' => 0, 'count' => 0]); // each from this amount up to the next
    $projects = $types = $cards = $donors = [];
    $total = $count = $max = 0;
    foreach (q("SELECT amount, name, phone, paid_at, card_type, content FROM donations WHERE $where AND status = 'paid' ORDER BY paid_at, id", $params) as $d) {
        $cents = report_cents($d['amount']);
        $clock = report_clock($d['paid_at']);
        $total += $cents;
        $count++;
        $max = max($max, $cents);
        report_add($series, gmdate($byDay ? 'Y-m-d' : 'Y-m', $clock), $cents);
        report_add($hours, (int)gmdate('G', $clock), $cents);
        report_add($weekdays, (int)gmdate('w', $clock), $cents);
        $size = 0;
        foreach (array_keys($sizes) as $s) if ($cents >= $s * 100) $size = $s;
        report_add($sizes, $size, $cents);
        report_add($cards, trim($d['card_type']), $cents);
        // the phone number tells donors apart; the newest name wins
        report_add($donors, $d['phone'], $cents);
        $donors[$d['phone']] = ['name' => $d['name'], 'last_at' => $d['paid_at']] + $donors[$d['phone']];
        $c = jparse($d['content']);
        $inThis = []; // a project or type counts a donation once, however many lines it has there
        foreach ($c['items'] ?? [] as $i) {
            $id = (string)$i['id'];
            $line = report_cents($i['amount']);
            $type = !empty($c['gift']) ? 'gift' : ($id === 'general' ? 'general' : 'project');
            report_add($projects, $id, $line, ['name' => $id === 'general' ? 'تبرع عام' : $i['name']]);
            report_add($types, $type, $line);
            if (isset($inThis["p$id"])) $projects[$id]['count']--;
            if (isset($inThis["t$type"])) $types[$type]['count']--;
            $inThis["p$id"] = $inThis["t$type"] = true;
        }
    }

    $prev = null;
    if (!$all) {
        $pTo = report_add_days($from, -1);
        $pFrom = report_add_days($from, -$days);
        [$w, $p] = report_where($pFrom, $pTo);
        $r = q("SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS t, COUNT(DISTINCT phone) AS d FROM donations WHERE $w AND status = 'paid'", $p)[0];
        $prev = ['from' => $pFrom, 'to' => $pTo, 'count' => (int)$r['n'], 'amount' => (float)$r['t'], 'donors' => (int)$r['d']];
    }
    $top = array_map(function ($d) { $d['phone'] = $d['key']; unset($d['key']); return $d; }, array_slice(report_out($donors), 0, 10));
    return ['from' => $from, 'to' => $to, 'by' => $byDay ? 'day' : 'month', 'gateway' => report_gateway(),
        'has_live' => (bool)q('SELECT id FROM donations WHERE is_test = 0 LIMIT 1'), 'has_test' => (bool)q('SELECT id FROM donations WHERE is_test = 1 LIMIT 1'),
        'amount' => $total / 100, 'count' => $count, 'max' => $max / 100,
        'donors' => count($donors), 'repeat_donors' => count(array_filter($donors, function ($d) { return $d['count'] > 1; })),
        'prev' => $prev, 'statuses' => report_statuses($where, $params),
        'series' => report_out($series, false), 'hours' => report_out($hours, false), 'weekdays' => report_out($weekdays, false), 'sizes' => report_out($sizes, false),
        'projects' => report_out($projects), 'types' => report_out($types), 'cards' => report_out($cards), 'top_donors' => $top];
});

// The payments table. The cards above it follow every filter except the status, which they are used to choose.
route('GET', '/api/admin/donations/list', function () {
    eid_ensure_schema();
    receipts_issue_missing();
    [$from, $to] = report_range();
    [$where, $params] = report_where($from, $to);
    $text = trim(strtr(str($_GET['q'] ?? '', 100), array_combine(['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'], range(0, 9))));
    if ($text !== '') {
        $cols = ['name', 'phone', 'email', 'ref', 'receipt_no', 'payment_id', 'visa_id', 'content'];
        $where .= ' AND (' . implode(' OR ', array_map(function ($c) { return "$c LIKE ? ESCAPE '!'"; }, $cols)) . ')';
        $params = array_merge($params, array_fill(0, count($cols), '%' . strtr($text, ['!' => '!!', '%' => '!%', '_' => '!_']) . '%'));
    }
    // "gift" or a project id ("general" for donations to no project), found in the JSON that pay_items() wrote
    $project = str($_GET['project'] ?? '', 20);
    if ($project === 'gift') $where .= " AND content NOT LIKE '%\"gift\":null%'";
    elseif (preg_match('/^(general|\d+)$/', $project)) $where .= " AND content LIKE '%\"id\":\"$project\"%'";
    $statuses = report_statuses($where, $params);

    $status = str($_GET['status'] ?? '', 20);
    if ($status === 'unsuccessful') $where .= " AND status IN ('failed', 'canceled')";
    elseif ($status !== '') { $where .= ' AND status = ?'; $params[] = $status; }
    $n = (int)q("SELECT COUNT(*) AS n FROM donations WHERE $where", $params)[0]['n'];
    $export = ($_GET['all'] ?? '') === '1';
    $size = $export ? EID_REPORT_EXPORT : EID_REPORT_PAGE;
    $pages = max(1, (int)ceil($n / $size));
    $page = $export ? 1 : min($pages, max(1, (int)str($_GET['page'] ?? '1', 9)));
    $rows = q("SELECT * FROM donations WHERE $where ORDER BY " . EID_REPORT_DATE . " DESC, id DESC LIMIT $size OFFSET " . ($page - 1) * $size, $params);
    return ['donations' => array_map('donation_row', $rows), 'total' => $n, 'page' => $page, 'pages' => $pages, 'page_size' => $size, 'statuses' => $statuses];
});

// Every project with its target, the raised amount written in /admin, and what was paid for it through the site in the period.
route('GET', '/api/admin/donations/projects', function () {
    eid_ensure_schema();
    [$from, $to] = report_range();
    [$where, $params] = report_where($from, $to);
    $paid = [];
    foreach (q("SELECT paid_at, content FROM donations WHERE $where AND status = 'paid' ORDER BY paid_at, id", $params) as $d) {
        $seen = [];
        foreach (jparse($d['content'])['items'] ?? [] as $i) {
            $id = (string)$i['id'];
            report_add($paid, $id, report_cents($i['amount']));
            if (isset($seen[$id])) $paid[$id]['count']--;
            $seen[$id] = true;
            $paid[$id]['name'] = $i['name'];
            $paid[$id]['last_at'] = $d['paid_at'];
        }
    }
    $label = function ($v) { return is_array($v) ? (string)(($v['ar'] ?? '') ?: ($v['en'] ?? '')) : (string)$v; };
    $num = function ($v) { return is_numeric($v) ? (float)$v : 0.0; };
    $row = function ($id, array $r) use (&$paid) {
        $p = $paid[$id] ?? ['cents' => 0, 'count' => 0];
        unset($paid[$id]);
        return $r + ['id' => (string)$id, 'section_id' => null, 'name' => '', 'image' => '', 'category' => '', 'target' => 0, 'raised' => 0, 'state' => 'active',
            'online' => $p['cents'] / 100, 'count' => $p['count'], 'last_at' => $p['last_at'] ?? null];
    };
    $out = [];
    foreach (q("SELECT i.id, i.section_id, i.content, i.is_visible, s.is_visible AS sec_visible, p.id AS page, p.is_visible AS page_visible
        FROM section_items i JOIN sections s ON s.id = i.section_id LEFT JOIN pages p ON p.id = s.page_id
        WHERE s.type IN (" . EID_PROJECT_TYPES . ") ORDER BY s.page_id IS NOT NULL, s.sort_order, s.id, i.sort_order, i.id") as $r) {
        $c = jparse($r['content']);
        $shown = (int)$r['is_visible'] && (int)$r['sec_visible'] && ($r['page'] === null || (int)$r['page_visible']);
        $out[] = $row((int)$r['id'], ['section_id' => (int)$r['section_id'], 'name' => $label($c['name'] ?? ''), 'image' => str($c['image'] ?? '', 500),
            'category' => $label($c['category'] ?? ''), 'target' => $num($c['target'] ?? 0), 'raised' => $num($c['raised'] ?? 0), 'state' => $shown ? 'active' : 'hidden']);
    }
    $out[] = $row('general', ['name' => 'تبرع عام', 'state' => 'general']);
    foreach (array_keys($paid) as $id) $out[] = $row($id, ['name' => $paid[$id]['name'], 'state' => 'deleted']); // deleted from the site since
    return ['projects' => $out];
});
