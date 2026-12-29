<?php
// Cases («حالات تراحم»): people in need whose support is raised one by one. A case is an item of a "cases" section,
// so donating, the cart, receipts and reports work as they do for campaigns (EID_PROJECT_TYPES).
// The public list is /cases; they are entered in /admin#/cases by managers and by editors with the "cases" permission.

const EID_CASE_GROUPS = ['adult', 'child', 'family'];

/** The section whose cases /cases and /admin#/cases show: the home page's first one. */
function cases_section()
{
    $rows = q("SELECT * FROM sections WHERE type = 'cases' ORDER BY page_id IS NOT NULL, sort_order, id LIMIT 1");
    return $rows ? section_row($rows[0]) : null;
}

function cases_items($sectionId, $visibleOnly)
{
    return array_map('item_row', q('SELECT * FROM section_items WHERE section_id = ?' . ($visibleOnly ? ' AND is_visible = 1' : '') . ' ORDER BY sort_order, id', [$sectionId]));
}

/** Checks a case before it is saved, and gives it the next free number if it has none. */
function case_content(array $c, $itemId = 0)
{
    $text = function ($v) { return is_array($v) ? trim((string)($v['ar'] ?? '')) : trim((string)$v); };
    if ($text($c['name'] ?? '') === '') throw new HttpError(400, 'اكتب عنوان الحالة بالعربي');
    foreach (['target' => 'المبلغ المطلوب', 'raised' => 'المبلغ المجموع'] as $k => $label) {
        $v = $c[$k] ?? 0;
        if ($v === '' || $v === null) $v = 0;
        if (!is_numeric($v) || $v < 0) throw new HttpError(400, "راجع «{$label}»");
        $c[$k] = $v + 0;
    }
    if ($c['target'] <= 0) throw new HttpError(400, 'اكتب المبلغ المطلوب للحالة');
    if (!in_array($c['group'] ?? '', EID_CASE_GROUPS, true)) $c['group'] = '';
    $used = [];
    foreach (q("SELECT i.id, i.content FROM section_items i JOIN sections s ON s.id = i.section_id WHERE s.type = 'cases' AND i.id <> ?", [$itemId]) as $r) {
        $used[] = trim((string)(jparse($r['content'])['number'] ?? ''));
    }
    $no = trim(str($c['number'] ?? '', 30));
    if ($no === '') $no = (string)(max(array_merge([1000], array_map('intval', array_filter($used, function ($n) { return preg_match('/^\d{1,9}$/', $n); })))) + 1);
    elseif (in_array($no, $used, true)) throw new HttpError(409, "رقم الحالة {$no} مستخدم في حالة تانية");
    $c['number'] = $no;
    return $c;
}

// The public list of every visible case (/cases).
route('GET', '/api/cases', function () {
    $s = cases_section();
    if (!$s || !$s['is_visible']) throw new HttpError(404, 'الصفحة غير موجودة');
    $s['items'] = cases_items($s['id'], true);
    $menu = array_map('menu_row', q('SELECT * FROM menu_items WHERE is_visible = 1'));
    return ['settings' => (object)get_setting('site', []), 'menu' => build_tree($menu), 'cases' => $s];
});

// Admin: every case, with what was paid for it online (real payments only, no donors' data).
route('GET', '/api/admin/cases', function () {
    $s = cases_section();
    if (!$s) return ['section' => null, 'cases' => []];
    $cents = [];
    foreach (q("SELECT content FROM donations WHERE status = 'paid' AND is_test = 0") as $d) {
        foreach (jparse($d['content'])['items'] ?? [] as $i) $cents[(string)$i['id']] = ($cents[(string)$i['id']] ?? 0) + (int)round((float)$i['amount'] * 100);
    }
    return ['section' => ['id' => $s['id'], 'is_visible' => $s['is_visible']], 'cases' => array_map(function ($i) use ($cents) {
        return $i + ['online' => ($cents[(string)$i['id']] ?? 0) / 100];
    }, cases_items($s['id'], false))];
});
