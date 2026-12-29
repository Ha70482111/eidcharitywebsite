<?php
// Database layer (PDO). MySQL in production; SQLite only for automated tests.

define('EID_CONFIG_FILE', getenv('EID_CONFIG_FILE') ?: __DIR__ . '/config.php');

function eid_config()
{
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    if (getenv('EID_DB_DRIVER') === 'sqlite') {
        $cfg = ['driver' => 'sqlite', 'sqlite_file' => getenv('EID_SQLITE_FILE') ?: ':memory:'];
    } elseif (is_file(EID_CONFIG_FILE)) {
        $cfg = require EID_CONFIG_FILE;
    } else {
        $cfg = false;
    }
    return $cfg;
}

function eid_connect(array $cfg)
{
    $opts = [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC];
    if (($cfg['driver'] ?? 'mysql') === 'sqlite') {
        return new PDO('sqlite:' . $cfg['sqlite_file'], null, null, $opts);
    }
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $cfg['db_host'] ?? 'localhost', (int)($cfg['db_port'] ?? 3306), $cfg['db_name']);
    return new PDO($dsn, $cfg['db_user'], $cfg['db_password'], $opts);
}

function db()
{
    static $pdo = null;
    if ($pdo === null) {
        $cfg = eid_config();
        if (!$cfg) throw new HttpError(503, 'الموقع لم يُجهَّز بعد');
        $pdo = eid_connect($cfg);
    }
    return $pdo;
}

function db_dialect(PDO $pdo = null)
{
    $pdo = $pdo ?: db();
    return $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'sqlite' : 'mysql';
}

/** Runs a query. SELECT returns rows; anything else returns ['insertId' => .., 'affectedRows' => ..]. */
function q($sql, array $params = [], PDO $pdo = null)
{
    $pdo = $pdo ?: db();
    $st = $pdo->prepare($sql);
    foreach (array_values($params) as $i => $v) {
        if (is_bool($v)) $v = $v ? 1 : 0;
        $type = $v === null ? PDO::PARAM_NULL : (is_int($v) ? PDO::PARAM_INT : PDO::PARAM_STR);
        $st->bindValue($i + 1, $v, $type);
    }
    $st->execute();
    if (preg_match('/^\s*select/i', $sql)) return $st->fetchAll();
    return ['insertId' => (int)$pdo->lastInsertId(), 'affectedRows' => $st->rowCount()];
}

function jparse($s, $fallback = [])
{
    if ($s === null || $s === '') return $fallback;
    $v = json_decode($s, true);
    return $v === null ? $fallback : $v;
}

function jenc($v)
{
    if (is_array($v) && empty($v)) return '{}';
    return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

function eid_ddl($dialect)
{
    $pk = $dialect === 'mysql' ? 'INT NOT NULL AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    $tail = $dialect === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
    $tables = [
        'admins' => "id $pk, username VARCHAR(100) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, created_at VARCHAR(30) NULL",
        'settings' => "k VARCHAR(100) NOT NULL PRIMARY KEY, v LONGTEXT NULL",
        'menu_items' => "id $pk, parent_id INT NULL, label_ar VARCHAR(255) NOT NULL DEFAULT '', label_en VARCHAR(255) NOT NULL DEFAULT '', url VARCHAR(500) NOT NULL DEFAULT '', sort_order INT NOT NULL DEFAULT 0, is_visible TINYINT NOT NULL DEFAULT 1, extra LONGTEXT NULL",
        'sections' => "id $pk, type VARCHAR(50) NOT NULL, name VARCHAR(255) NOT NULL DEFAULT '', sort_order INT NOT NULL DEFAULT 0, is_visible TINYINT NOT NULL DEFAULT 1, content LONGTEXT NULL",
        'pages' => "id $pk, slug VARCHAR(120) NOT NULL UNIQUE, title_ar VARCHAR(255) NOT NULL DEFAULT '', title_en VARCHAR(255) NOT NULL DEFAULT '', sort_order INT NOT NULL DEFAULT 0, is_visible TINYINT NOT NULL DEFAULT 1, content LONGTEXT NULL",
        'section_items' => "id $pk, section_id INT NOT NULL, sort_order INT NOT NULL DEFAULT 0, is_visible TINYINT NOT NULL DEFAULT 1, content LONGTEXT NULL",
        'login_attempts' => "id $pk, ip VARCHAR(64) NOT NULL, attempted_at INT NOT NULL",
        'form_entries' => "id $pk, section_id INT NOT NULL, form_name VARCHAR(255) NOT NULL DEFAULT '', created_at VARCHAR(30) NOT NULL DEFAULT '', is_read TINYINT NOT NULL DEFAULT 0, ip VARCHAR(64) NOT NULL DEFAULT '', content LONGTEXT NULL",
        'donations' => "id $pk, ref VARCHAR(40) NOT NULL UNIQUE, payment_id VARCHAR(40) NOT NULL DEFAULT '', status VARCHAR(20) NOT NULL DEFAULT 'pending', is_test TINYINT NOT NULL DEFAULT 0, amount DECIMAL(12,2) NOT NULL, name VARCHAR(130) NOT NULL DEFAULT '', phone VARCHAR(20) NOT NULL DEFAULT '', email VARCHAR(255) NOT NULL DEFAULT '', created_at VARCHAR(30) NOT NULL DEFAULT '', paid_at VARCHAR(30) NULL, visa_id VARCHAR(64) NOT NULL DEFAULT '', card_type VARCHAR(40) NOT NULL DEFAULT '', ip VARCHAR(64) NOT NULL DEFAULT '', content LONGTEXT NULL",
        'donors' => "id $pk, first_name VARCHAR(60) NOT NULL DEFAULT '', last_name VARCHAR(60) NOT NULL DEFAULT '', phone VARCHAR(20) NOT NULL DEFAULT '', email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, session_v INT NOT NULL DEFAULT 1, created_at VARCHAR(30) NOT NULL DEFAULT '', verified_at VARCHAR(30) NULL",
        'receipt_series' => "series VARCHAR(20) NOT NULL PRIMARY KEY, last_no INT NOT NULL DEFAULT 0",
    ];
    $out = [];
    foreach ($tables as $name => $cols) $out[] = "CREATE TABLE IF NOT EXISTS $name ($cols)$tail";
    return $out;
}

/** Creates tables if missing and fills a brand-new database with the starting content. */
function eid_ensure_schema(PDO $pdo = null)
{
    $pdo = $pdo ?: db();
    foreach (eid_ddl(db_dialect($pdo)) as $stmt) $pdo->exec($stmt);
    eid_add_column($pdo, 'sections', 'page_id', 'INT NULL');
    // Accounts: the existing ones become managers; editors get their menu items and the cases permission in perms ({"menu": [ids], "cases": true}).
    eid_add_column($pdo, 'admins', 'role', "VARCHAR(20) NOT NULL DEFAULT 'manager'");
    eid_add_column($pdo, 'admins', 'is_active', 'TINYINT NOT NULL DEFAULT 1');
    eid_add_column($pdo, 'admins', 'perms', 'LONGTEXT NULL');
    $n = (int)q('SELECT COUNT(*) AS n FROM sections', [], $pdo)[0]['n'];
    $m = (int)q("SELECT COUNT(*) AS m FROM settings WHERE k = 'site'", [], $pdo)[0]['m'];
    if ($n === 0 && $m === 0) eid_seed($pdo);
    foreach (['receipt_no' => 'VARCHAR(30) NULL', 'receipt_mails' => 'INT NOT NULL DEFAULT 0', 'receipt_mailed_at' => 'VARCHAR(30) NULL',
        'gateway' => 'LONGTEXT NULL', 'gateway_at' => 'VARCHAR(30) NULL',
        'donor_id' => 'INT NULL', 'guest_key' => 'VARCHAR(64) NULL'] as $col => $def) eid_add_column($pdo, 'donations', $col, $def);
    eid_import_pages($pdo);
    eid_import_pages($pdo, 'pages_imported_2', ['success-stories']);
    eid_import_donations($pdo);
    eid_link_pages($pdo);
    eid_link_pages($pdo, 'pages_linked_2', false);
    eid_add_gift($pdo);
    eid_import_pages($pdo, 'pages_imported_3', ['volunteer', 'partnerships']);
    eid_link_pages($pdo, 'pages_linked_3', false);
    eid_news_details($pdo);
    eid_swap_about_columns($pdo);
    eid_update_org_details($pdo);
    eid_add_cases($pdo);
    eid_cases_background($pdo);
}

/** One-time pass: the cases section was added with the same background as the gift section under it; it becomes warm grey unless the owner has changed it. */
function eid_cases_background(PDO $pdo)
{
    if (q("SELECT k FROM settings WHERE k = 'cases_bg'", [], $pdo)) return;
    try {
        q("INSERT INTO settings (k, v) VALUES ('cases_bg', ?)", [json_encode(gmdate('c'))], $pdo);
    } catch (PDOException $e) {
        return; // another request is doing it right now
    }
    foreach (q("SELECT id, content FROM sections WHERE type = 'cases'", [], $pdo) as $s) {
        $c = jparse($s['content']);
        if (($c['bg'] ?? '') !== 'cream') continue;
        $c['bg'] = 'warm';
        q('UPDATE sections SET content = ? WHERE id = ?', [jenc($c), (int)$s['id']], $pdo);
    }
}

/**
 * One-time addition of the «حالات تراحم» section in the place of the home page's first campaigns section. It starts empty
 * and the site shows nothing for it; the campaigns stay there (marked «until_cases») until the first case is visible.
 * Links to the campaigns' anchor go to the donations page, which keeps listing them. Guarded by 'cases_added'.
 */
function eid_add_cases(PDO $pdo)
{
    if (q("SELECT k FROM settings WHERE k = 'cases_added'", [], $pdo)) return;
    $s = json_decode(file_get_contents(__DIR__ . '/seed.json'), true)['cases'] ?? null;
    if (!$s) return;
    $pdo->beginTransaction();
    try {
        q("INSERT INTO settings (k, v) VALUES ('cases_added', ?)", [json_encode(gmdate('c'))], $pdo);
        $old = null;
        $order = 1;
        foreach (q('SELECT * FROM sections WHERE page_id IS NULL ORDER BY sort_order, id', [], $pdo) as $sec) {
            if ($sec['type'] === 'campaigns' && empty(jparse($sec['content'])['listing_only'])) { $old = $sec; break; }
            if ($sec['type'] === 'hero' && $order === 1) $order = (int)$sec['sort_order'] + 1;
        }
        if ($old) {
            $order = (int)$old['sort_order'];
            $c = jparse($old['content']);
            $c['until_cases'] = true;
            q('UPDATE sections SET content = ? WHERE id = ?', [jenc($c), (int)$old['id']], $pdo);
            $anchor = trim((string)($c['anchor'] ?? ''));
            if ($anchor !== '') {
                q('UPDATE menu_items SET url = ? WHERE url = ?', ['/donate', "#$anchor"], $pdo);
                foreach (['menu_items' => ['id', 'extra'], 'settings' => ['k', 'v'], 'sections' => ['id', 'content'], 'section_items' => ['id', 'content']] as $table => [$key, $col]) {
                    foreach (q("SELECT $key AS id, $col AS c FROM $table" . ($table === 'settings' ? " WHERE k = 'site'" : ''), [], $pdo) as $r) {
                        $text = str_replace(json_encode("#$anchor", JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), '"/donate"', (string)$r['c']);
                        if ($text !== (string)$r['c']) q("UPDATE $table SET $col = ? WHERE $key = ?", [$text, $r['id']], $pdo);
                    }
                }
            }
        }
        q('UPDATE sections SET sort_order = sort_order + 1 WHERE page_id IS NULL AND sort_order >= ?', [$order], $pdo);
        q('INSERT INTO sections (type, name, sort_order, is_visible, content, page_id) VALUES (?, ?, ?, 1, ?, NULL)', [$s['type'], $s['name'], $order, jenc($s['content'])], $pdo);
        $pdo->commit();
    } catch (PDOException $e) {
        $pdo->rollBack(); // another request is doing it right now, or the next one tries again
    }
}

/**
 * One-time pass: the sample phone, e-mail and licence texts still saved in the site's settings and sections become the
 * foundation's real ones. Only these exact old texts change, so anything the owner has already rewritten stays.
 */
function eid_update_org_details(PDO $pdo)
{
    if (q("SELECT k FROM settings WHERE k = 'org_details_updated'", [], $pdo)) return;
    $new = [
        '+974 4000 0000' => '+974 4040 5555',
        'info@eid-charity.qa' => 'info@eidcharity.net',
        'رقم الترخيص: 001/2010' => 'رقم قيد المنشأة: 00005903',
        'License No: 001/2010' => 'Establishment Registration No: 00005903',
        'مرخصة من وزارة التنمية الاجتماعية والأسرة' => 'مرخصة من هيئة تنظيم الأعمال الخيرية',
        'مرخص من وزارة التنمية الاجتماعية والأسرة' => 'مرخص من هيئة تنظيم الأعمال الخيرية',
        'Licensed by Ministry of Social Development & Family' => 'Licensed by the Regulatory Authority for Charitable Activities',
    ];
    $pdo->beginTransaction();
    try {
        q("INSERT INTO settings (k, v) VALUES ('org_details_updated', ?)", [json_encode(gmdate('c'))], $pdo);
        foreach (['settings' => ['k', 'v'], 'sections' => ['id', 'content'], 'section_items' => ['id', 'content']] as $table => [$key, $col]) {
            foreach (q("SELECT $key AS id, $col AS c FROM $table" . ($table === 'settings' ? " WHERE k = 'site'" : ''), [], $pdo) as $r) {
                $text = strtr((string)$r['c'], $new); // none of these texts has a character that JSON escapes here (see jenc)
                if ($text !== (string)$r['c']) q("UPDATE $table SET $col = ? WHERE $key = ?", [$text, $r['id']], $pdo);
            }
        }
        $pdo->commit();
    } catch (PDOException $e) {
        $pdo->rollBack(); // another request is doing it right now, or the next one tries again
    }
}

/**
 * One-time pass: in the "من نحن" mega menu, the 4th column (the last one if there are fewer) swaps places with the 1st.
 * The groups' sort order follows the new columns, so the mobile menu shows them in the same order.
 */
function eid_swap_about_columns(PDO $pdo)
{
    if (q("SELECT k FROM settings WHERE k = 'about_cols_swapped'", [], $pdo)) return;
    try {
        q("INSERT INTO settings (k, v) VALUES ('about_cols_swapped', ?)", [json_encode(gmdate('c'))], $pdo);
    } catch (PDOException $e) {
        return; // another request is doing it right now
    }
    $about = null;
    foreach (q('SELECT * FROM menu_items WHERE parent_id IS NULL ORDER BY sort_order, id', [], $pdo) as $m)
        if (eid_norm($m['label_ar']) === eid_norm('من نحن')) { $about = $m; break; }
    if (!$about) return;
    $groups = q('SELECT * FROM menu_items WHERE parent_id = ? ORDER BY sort_order, id', [(int)$about['id']], $pdo);
    $colOf = function ($g) { return max(1, (int)(jparse($g['extra'])['col'] ?? 1)); };
    $cols = array_values(array_unique(array_map($colOf, $groups)));
    sort($cols);
    if (count($cols) < 2) return;
    $a = $cols[0];
    $b = $cols[min(3, count($cols) - 1)];
    foreach ($groups as $k => $g) {
        $c = $colOf($g);
        $new = $c === $a ? $b : ($c === $b ? $a : $c);
        $groups[$k]['col'] = $new;
        if ($new !== $c) {
            $extra = jparse($g['extra']);
            $extra['col'] = $new;
            q('UPDATE menu_items SET extra = ? WHERE id = ?', [jenc($extra), (int)$g['id']], $pdo);
        }
    }
    $pos = array_flip(array_keys($groups));
    uksort($groups, function ($x, $y) use ($groups, $pos) { return $groups[$x]['col'] - $groups[$y]['col'] ?: $pos[$x] - $pos[$y]; });
    $i = 0;
    foreach ($groups as $g) q('UPDATE menu_items SET sort_order = ? WHERE id = ?', [++$i, (int)$g['id']], $pdo);
}

/** One-time pass: the card sections of the news page (/page/news) open a details page for each news item. */
function eid_news_details(PDO $pdo)
{
    if (q("SELECT k FROM settings WHERE k = 'news_details'", [], $pdo)) return;
    try {
        q("INSERT INTO settings (k, v) VALUES ('news_details', ?)", [json_encode(gmdate('c'))], $pdo);
    } catch (PDOException $e) {
        return; // another request is doing it right now
    }
    foreach (q("SELECT s.* FROM sections s JOIN pages p ON p.id = s.page_id WHERE p.slug = 'news' AND s.type = 'cards'", [], $pdo) as $sec) {
        $c = jparse($sec['content']);
        $c['open_details'] = true;
        q('UPDATE sections SET content = ? WHERE id = ?', [jenc($c), (int)$sec['id']], $pdo);
    }
}

/** Adds a column to a table that already exists (databases created before the column was introduced). */
function eid_add_column(PDO $pdo, $table, $column, $def)
{
    try {
        $pdo->query("SELECT $column FROM $table LIMIT 1");
    } catch (PDOException $e) {
        try {
            $pdo->exec("ALTER TABLE $table ADD COLUMN $column $def");
        } catch (PDOException $e) {
            $pdo->query("SELECT $column FROM $table LIMIT 1"); // fine if another request has just added it
        }
    }
}

/**
 * One-time import of the sub-pages (content taken from the old website) into an existing database.
 * The $guard setting is written first and acts as a lock, so the pages are added only once
 * and never come back after the owner edits or deletes them in /admin.
 * Pages added to tools/pages.js later are imported with a new guard and their slugs in $only.
 */
function eid_import_pages(PDO $pdo, $guard = 'pages_imported', array $only = null)
{
    if (q('SELECT k FROM settings WHERE k = ?', [$guard], $pdo)) return;
    try {
        q('INSERT INTO settings (k, v) VALUES (?, ?)', [$guard, json_encode(gmdate('c'))], $pdo);
    } catch (PDOException $e) {
        return; // another request is importing right now
    }
    $data = json_decode(file_get_contents(__DIR__ . '/seed.json'), true);
    $pdo->beginTransaction();
    try {
        foreach (array_values($data['pages'] ?? []) as $i => $p) {
            if ($only !== null && !in_array($p['slug'], $only, true)) continue;
            if (q('SELECT id FROM pages WHERE slug = ?', [$p['slug']], $pdo)) continue;
            $r = q('INSERT INTO pages (slug, title_ar, title_en, sort_order, is_visible, content) VALUES (?, ?, ?, ?, ?, ?)',
                [$p['slug'], $p['title']['ar'], $p['title']['en'], $i + 1, ($p['visible'] ?? true) ? 1 : 0, jenc($p['content'] ?? [])], $pdo);
            foreach (array_values($p['sections']) as $j => $s) {
                $sr = q('INSERT INTO sections (type, name, sort_order, is_visible, content, page_id) VALUES (?, ?, ?, 1, ?, ?)',
                    [$s['type'], $s['name'], $j + 1, jenc($s['content']), $r['insertId']], $pdo);
                foreach (array_values($s['items'] ?? []) as $k => $item) {
                    q('INSERT INTO section_items (section_id, sort_order, is_visible, content) VALUES (?, ?, 1, ?)',
                        [$sr['insertId'], $k + 1, jenc($item)], $pdo);
                }
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        q('DELETE FROM settings WHERE k = ?', [$guard], $pdo);
        throw $e;
    }
}

/**
 * One-time import of the donation projects (taken from donate.eidcharity.net) as a campaigns section that
 * shows on the donations page (/donate) only. Guarded by the 'donations_imported' setting like the pages.
 */
function eid_import_donations(PDO $pdo)
{
    if (q("SELECT k FROM settings WHERE k = 'donations_imported'", [], $pdo)) return;
    try {
        q("INSERT INTO settings (k, v) VALUES ('donations_imported', ?)", [json_encode(gmdate('c'))], $pdo);
    } catch (PDOException $e) {
        return; // another request is importing right now
    }
    $s = json_decode(file_get_contents(__DIR__ . '/seed.json'), true)['donations'] ?? null;
    if (!$s) return;
    $pdo->beginTransaction();
    try {
        $order = (int)q('SELECT COALESCE(MAX(sort_order), 0) AS m FROM sections WHERE page_id IS NULL', [], $pdo)[0]['m'];
        $r = q('INSERT INTO sections (type, name, sort_order, is_visible, content, page_id) VALUES (?, ?, ?, 1, ?, NULL)',
            [$s['type'], $s['name'], $order + 1, jenc($s['content'])], $pdo);
        foreach (array_values($s['items']) as $k => $item) {
            q('INSERT INTO section_items (section_id, sort_order, is_visible, content) VALUES (?, ?, 1, ?)',
                [$r['insertId'], $k + 1, jenc($item)], $pdo);
        }
        // The home page's "All campaigns" buttons that link nowhere now open the donations page.
        foreach (q("SELECT id, content FROM sections WHERE type = 'campaigns' AND id <> ?", [$r['insertId']], $pdo) as $c) {
            $cc = jparse($c['content']);
            if (in_array($cc['button_url'] ?? '', ['', '#'], true) && !empty($cc['button'])) {
                $cc['button_url'] = '/donate';
                q('UPDATE sections SET content = ? WHERE id = ?', [jenc($cc), $c['id']], $pdo);
            }
        }
        // The header's donate button used to point at the home page's quick-donation card; send it to the new page.
        $site = q("SELECT v FROM settings WHERE k = 'site'", [], $pdo);
        if ($site) {
            $v = jparse($site[0]['v']);
            if (($v['donate_url'] ?? '') === '#donate' || ($v['donate_url'] ?? '') === '') {
                $v['donate_url'] = '/donate';
                q("UPDATE settings SET v = ? WHERE k = 'site'", [jenc($v)], $pdo);
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        q("DELETE FROM settings WHERE k = 'donations_imported'", [], $pdo);
        throw $e;
    }
}

/**
 * One-time addition of the «أغلى هدية» gift section to the home page, right after its first campaigns section
 * (or after the hero). Guarded by the 'gift_added' setting, so a section the owner hides or deletes stays that way.
 */
function eid_add_gift(PDO $pdo)
{
    if (q("SELECT k FROM settings WHERE k = 'gift_added'", [], $pdo)) return;
    try {
        q("INSERT INTO settings (k, v) VALUES ('gift_added', ?)", [json_encode(gmdate('c'))], $pdo);
    } catch (PDOException $e) {
        return; // another request is adding it right now
    }
    $s = json_decode(file_get_contents(__DIR__ . '/seed.json'), true)['gift'] ?? null;
    if (!$s) return;
    $pdo->beginTransaction();
    try {
        $after = null;
        foreach (q('SELECT * FROM sections WHERE page_id IS NULL ORDER BY sort_order, id', [], $pdo) as $sec) {
            $c = jparse($sec['content']);
            if ($sec['type'] === 'campaigns' && empty($c['listing_only'])) { $after = $sec; break; }
            if ($sec['type'] === 'hero' && !$after) $after = $sec;
        }
        $order = $after ? (int)$after['sort_order'] + 1 : 1;
        q('UPDATE sections SET sort_order = sort_order + 1 WHERE page_id IS NULL AND sort_order >= ?', [$order], $pdo);
        $r = q('INSERT INTO sections (type, name, sort_order, is_visible, content, page_id) VALUES (?, ?, ?, 1, ?, NULL)',
            [$s['type'], $s['name'], $order, jenc($s['content'])], $pdo);
        foreach (array_values($s['items']) as $k => $item) {
            q('INSERT INTO section_items (section_id, sort_order, is_visible, content) VALUES (?, ?, 1, ?)',
                [$r['insertId'], $k + 1, jenc($item)], $pdo);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        q("DELETE FROM settings WHERE k = 'gift_added'", [], $pdo);
        throw $e;
    }
}

function eid_seed(PDO $pdo)
{
    $data = json_decode(file_get_contents(__DIR__ . '/seed.json'), true);
    $pdo->beginTransaction();
    try {
        q('INSERT INTO settings (k, v) VALUES (?, ?)', ['site', jenc($data['settings'])], $pdo);
        $insertMenu = function ($items, $parentId) use (&$insertMenu, $pdo) {
            foreach (array_values($items) as $i => $it) {
                $r = q('INSERT INTO menu_items (parent_id, label_ar, label_en, url, sort_order, is_visible, extra) VALUES (?, ?, ?, ?, ?, 1, ?)',
                    [$parentId, $it['label']['ar'], $it['label']['en'], $it['url'] ?? '', $i + 1, jenc($it['extra'] ?? [])], $pdo);
                if (!empty($it['children'])) $insertMenu($it['children'], $r['insertId']);
            }
        };
        $insertMenu($data['menu'], null);
        foreach (array_values($data['sections']) as $i => $s) {
            $r = q('INSERT INTO sections (type, name, sort_order, is_visible, content) VALUES (?, ?, ?, 1, ?)',
                [$s['type'], $s['name'], $i + 1, jenc($s['content'])], $pdo);
            foreach (array_values($s['items']) as $j => $item) {
                q('INSERT INTO section_items (section_id, sort_order, is_visible, content) VALUES (?, ?, 1, ?)',
                    [$r['insertId'], $j + 1, jenc($item)], $pdo);
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

function get_setting($k, $fallback = null)
{
    $rows = q('SELECT v FROM settings WHERE k = ?', [$k]);
    return $rows ? jparse($rows[0]['v'], $fallback) : $fallback;
}

function set_setting($k, $value)
{
    $v = is_string($value) ? json_encode($value) : jenc($value);
    if (q('SELECT k FROM settings WHERE k = ?', [$k])) q('UPDATE settings SET v = ? WHERE k = ?', [$v, $k]);
    else q('INSERT INTO settings (k, v) VALUES (?, ?)', [$k, $v]);
}

/** Arabic text normalized for matching labels (spaces, hamza forms, taa marbuta, alef maqsura). */
function eid_norm($s)
{
    $s = trim(preg_replace('/\s+/u', ' ', (string)$s));
    return strtr($s, ['أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ة' => 'ه', 'ى' => 'ي']);
}

/**
 * Which link each existing label should get once the sub-pages exist: label (Arabic) → page slug, full URL or site path.
 * "/donate?q=<word>" opens the donations page searched for that word; it is used only while a visible campaign
 * has the word in its name or category (see eid_link_pages), otherwise the label stays hidden.
 */
function eid_page_link_map()
{
    $map = [
        'about' => ['عن عيد الخيرية', 'نبذة عن المؤسسة', 'عن المؤسسة', 'نبذة عن عيد الخيرية'],
        'vision-mission' => ['الرؤية والرسالة', 'الرؤية والرسالة والقيم'],
        'goals' => ['أهداف المؤسسة', 'أهدافنا'],
        'organizational-structure' => ['الهيكل التنظيمي'],
        'chairman' => ['رئيس مجلس الإدارة', 'نبذة عن مجلس الإدارة', 'مجلس الإدارة'],
        'board-members' => ['أعضاء مجلس الإدارة'],
        'governance-policies' => ['الحوكمة', 'سياسات الحوكمة', 'سياسة الإدارة المتكاملة', 'السياسات'],
        'whistleblowing' => ['الإبلاغ', 'الإبلاغ عن المخالفات'],
        'committees' => ['لجان المؤسسة'],
        'annual-financial-reports' => ['المساءلة والشفافية', 'الشفافية والمساءلة', 'تقارير سنوية', 'التقارير السنوية', 'القوائم المالية',
            'تقارير المدقق المستقل', 'التقارير المالية الختامية السنوية', 'البيانات المالية'],
        'waqf-financial-reports' => ['التقارير المالية للأوقاف الخيرية', 'تقارير الأوقاف'],
        'achievements' => ['إنجازات النشاط', 'إنجازاتنا'],
        'qatar-guests-center' => ['مركز ضيوف قطر', 'ضيوف قطر'],
        'eid-cultural-center' => ['مركز عيد الثقافي', 'عيد الثقافي'],
        'eid-womens-center' => ['مركز عيد النسائي', 'عيد النسائي'],
        'news' => ['أخبار', 'أخبار المؤسسة', 'المركز الإعلامي'],
        'success-stories' => ['قصص نجاح', 'قصص النجاح', 'اقرأ القصة'],
        'awards' => ['جوائز المؤسسة', 'الجوائز'],
        'annual-harvest' => ['الحصاد السنوي', 'تقارير وإصدارات'],
        'financial-reports' => ['التقارير المالية'],
        'contact' => ['اتصل بنا', 'أتصل بنا', 'تواصل معنا'],
        'volunteer' => ['تطوع', 'تطوع معنا', 'التطوع'],
        'partnerships' => ['كن شريكًا', 'كن شريكا', 'الشراكات', 'اكتشف الشراكات', 'شراكات'],
        'http://hifzalnaema.com/' => ['مركز حفظ النعمة', 'حفظ النعمة'],
        // The foundation's app, as linked from donate.eidcharity.net
        'https://apps.apple.com/us/app/%D8%B9%D9%8A%D8%AF-%D8%A7%D9%84%D8%AE%D9%8A%D8%B1%D9%8A%D8%A9/id6759623769' => ['تطبيقاتنا', 'تطبيق عيد الخيرية'],
        // Areas of giving → the donations page
        '/donate' => ['تبرع', 'المشاريع', 'المشاريع الخيرية', 'استعرض جميع فرص التبرع', 'فرص التبرع'],
        '/donate?q=زكاة' => ['الزكاة', 'زكاة', 'زكاة المال'],
        '/donate?q=صدق' => ['الصدقات', 'صدقات', 'صدقة عامة'],
        '/donate?q=كفال' => ['الكفالات', 'كفالات'],
        '/donate?q=طعام' => ['إطعام الطعام', 'مشاريع طعام', 'حملة إطعام رمضان'],
        '/donate?q=سلال' => ['السلال الغذائية', 'سلال غذائية'],
        '/donate?q=سقيا' => ['سقيا الماء', 'مشاريع المياه', 'مشروع سقيا الماء'],
        '/donate?q=أيتام' => ['كفالة أيتام', 'كفالة الأيتام', 'كفالة أيتام اليمن'],
        '/donate?q=أسر' => ['كفالة أسر'],
        '/donate?q=طالب' => ['كفالة طلاب', 'كفالة طالب علم'],
        '/donate?q=مرضى' => ['علاج المرضى', 'علاج مرضى', 'مشاريع الصحة'],
        '/donate?q=كربة' => ['تفريج كربة'],
        '/donate?q=الأرامل' => ['دعم الأرامل والمطلقات'],
        '/donate?q=كبار' => ['رعاية كبار القدر', 'رعاية كبار السن'],
        '/donate?q=وقف' => ['الوقف', 'الوقف الخيري', 'مشاريع الوقف'],
        '/donate?q=إغاثة' => ['إغاثة', 'الإغاثة الطارئة'],
        '/donate?q=رمضان' => ['حملات رمضان'],
        '/donate?q=تعليم' => ['مشاريع التعليم'],
        '/donate?q=تنمية' => ['مشاريع التنمية'],
    ];
    $out = [];
    foreach ($map as $target => $labels) foreach ($labels as $l) $out[eid_norm($l)] = $target;
    return $out;
}

/**
 * One-time pass (guarded by the $guard setting) that points the existing menu, top bar, footer and
 * home-page cards/buttons at the sub-pages. Only empty or "#" links are filled, so links the owner set stay
 * as they are; links still empty after it are hidden by the site until the owner gives them a page.
 * With $addMissing, visible pages the menu still doesn't reach are added as a new group under "من نحن".
 */
function eid_link_pages(PDO $pdo, $guard = 'pages_linked', $addMissing = true)
{
    if (q('SELECT k FROM settings WHERE k = ?', [$guard], $pdo)) return;
    if (!q('SELECT id FROM pages', [], $pdo)) return; // nothing to link yet
    try {
        q('INSERT INTO settings (k, v) VALUES (?, ?)', [$guard, json_encode(gmdate('c'))], $pdo);
    } catch (PDOException $e) {
        return;
    }
    $visible = [];
    foreach (q('SELECT slug, title_ar, title_en FROM pages WHERE is_visible = 1 ORDER BY sort_order, id', [], $pdo) as $p) $visible[$p['slug']] = $p;
    // Names and categories of the campaigns shown on /donate, for the "/donate?q=" links.
    $campaigns = '';
    foreach (q("SELECT i.content FROM section_items i JOIN sections s ON s.id = i.section_id LEFT JOIN pages p ON p.id = s.page_id
        WHERE s.type = 'campaigns' AND s.is_visible = 1 AND i.is_visible = 1 AND (s.page_id IS NULL OR p.is_visible = 1)", [], $pdo) as $r) {
        $c = jparse($r['content']);
        $campaigns .= ' ' . ($c['name']['ar'] ?? '') . ' ' . ($c['category']['ar'] ?? '');
    }
    $map = eid_page_link_map();
    // New link for a label, or null. $url is the current link; "#contact" (the footer) also counts as empty for the contact page.
    $linkFor = function ($label, $url) use ($map, $visible, $campaigns) {
        $url = trim((string)$url);
        $target = $map[eid_norm($label)] ?? null;
        if ($target === null) return null;
        if (!($url === '' || $url === '#' || ($target === 'contact' && $url === '#contact'))) return null;
        if (strpos($target, '/donate?q=') === 0) return strpos($campaigns, substr($target, 10)) !== false ? $target : null;
        if (strpos($target, 'http') === 0 || $target[0] === '/') return $target;
        return isset($visible[$target]) ? '/page/' . $target : null;
    };
    $pdo->beginTransaction();
    try {
        // Menu
        $menu = q('SELECT * FROM menu_items ORDER BY sort_order, id', [], $pdo);
        foreach ($menu as $m) {
            $new = $linkFor($m['label_ar'], $m['url']);
            if ($new !== null) q('UPDATE menu_items SET url = ? WHERE id = ?', [$new, (int)$m['id']], $pdo);
            $extra = jparse($m['extra']);
            if ($m['parent_id'] === null && eid_norm($m['label_ar']) === eid_norm('من نحن') && isset($extra['featured'])
                && in_array(trim((string)($extra['featured']['url'] ?? '')), ['', '#'], true) && isset($visible['about'])) {
                $extra['featured']['url'] = '/page/about';
                q('UPDATE menu_items SET extra = ? WHERE id = ?', [jenc($extra), (int)$m['id']], $pdo);
            }
        }
        // Top bar and footer
        $site = jparse(q("SELECT v FROM settings WHERE k = 'site'", [], $pdo)[0]['v'] ?? '');
        $fix = function (&$links) use ($linkFor) {
            foreach ($links as &$l) {
                $new = $linkFor($l['label']['ar'] ?? '', $l['url'] ?? '');
                if ($new !== null) $l['url'] = $new;
            }
        };
        if (!empty($site['topbar_links'])) $fix($site['topbar_links']);
        if (!empty($site['footer_columns'])) foreach ($site['footer_columns'] as &$col) if (!empty($col['links'])) $fix($col['links']);
        unset($col);
        if ($site) q("UPDATE settings SET v = ? WHERE k = 'site'", [jenc($site)], $pdo);
        // Home-page cards and section buttons (a section's button is matched by its section type, then by its label)
        $buttons = ['governance' => 'governance-policies', 'media' => 'news', 'story' => 'success-stories'];
        foreach (q('SELECT * FROM sections WHERE page_id IS NULL', [], $pdo) as $sec) {
            $c = jparse($sec['content']);
            if (in_array(trim((string)($c['button_url'] ?? '')), ['', '#'], true) && !empty($c['button'])) {
                $slug = $buttons[$sec['type']] ?? null;
                $new = $slug !== null && isset($visible[$slug]) ? '/page/' . $slug : $linkFor($c['button']['ar'] ?? '', '');
                if ($new !== null) {
                    $c['button_url'] = $new;
                    q('UPDATE sections SET content = ? WHERE id = ?', [jenc($c), (int)$sec['id']], $pdo);
                }
            }
            if ($sec['type'] === 'campaigns') continue; // a campaign card without a link opens its own donation page
            foreach (q('SELECT * FROM section_items WHERE section_id = ?', [(int)$sec['id']], $pdo) as $it) {
                $ic = jparse($it['content']);
                $label = $ic['name']['ar'] ?? ($ic['title']['ar'] ?? '');
                $new = $label === '' ? null : $linkFor($label, $ic['url'] ?? '');
                if ($new !== null) {
                    $ic['url'] = $new;
                    q('UPDATE section_items SET content = ? WHERE id = ?', [jenc($ic), (int)$it['id']], $pdo);
                }
            }
        }
        // Visible pages the menu still doesn't link to → new group under "من نحن"
        $about = null;
        if ($addMissing) {
            foreach ($menu as $m) if ($m['parent_id'] === null && eid_norm($m['label_ar']) === eid_norm('من نحن')) { $about = $m; break; }
            if (!$about) foreach ($menu as $m) if ($m['parent_id'] === null) { $about = $m; break; } // menu was renamed: use its first item
        }
        if ($about) {
            $linked = array_column(q('SELECT url FROM menu_items', [], $pdo), 'url');
            $missing = array_filter($visible, function ($p) use ($linked) { return !in_array('/page/' . $p['slug'], $linked, true); });
            if ($missing) {
                $groups = q('SELECT extra FROM menu_items WHERE parent_id = ?', [(int)$about['id']], $pdo);
                $col = 1;
                foreach ($groups as $g) $col = max($col, (int)(jparse($g['extra'])['col'] ?? 1));
                $col = min(4, $col + ($groups ? 1 : 0));
                $order = (int)q('SELECT COALESCE(MAX(sort_order), 0) AS m FROM menu_items WHERE parent_id = ?', [(int)$about['id']], $pdo)[0]['m'] + 1;
                $g = q('INSERT INTO menu_items (parent_id, label_ar, label_en, url, sort_order, is_visible, extra) VALUES (?, ?, ?, ?, ?, 1, ?)',
                    [(int)$about['id'], 'المؤسسة', 'The Foundation', '', $order, jenc(['col' => $col])], $pdo);
                $i = 0;
                foreach ($missing as $p) {
                    q('INSERT INTO menu_items (parent_id, label_ar, label_en, url, sort_order, is_visible, extra) VALUES (?, ?, ?, ?, ?, 1, ?)',
                        [$g['insertId'], $p['title_ar'], $p['title_en'], '/page/' . $p['slug'], ++$i, '{}'], $pdo);
                }
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        q('DELETE FROM settings WHERE k = ?', [$guard], $pdo);
        throw $e;
    }
}
