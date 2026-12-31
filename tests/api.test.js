// API tests for the PHP backend. Run with: npm test
// Starts PHP's built-in server with SQLite (instead of MySQL) in a temporary folder.
const test = require('node:test')
const assert = require('node:assert')
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const net = require('node:net')
const readline = require('node:readline')
const crypto = require('node:crypto')

const ROOT = path.join(__dirname, '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eid-php-'))
const docroot = path.join(tmp, 'public')
let base, token, php

// A stand-in for SkipCash's API: remembers created payments and answers with whatever the test sets on them.
const skipcash = { payments: {}, requests: [], down: false }
const gateway = http.createServer((req, res) => {
  let raw = ''
  req.on('data', d => { raw += d })
  req.on('end', () => {
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)) }
    if (skipcash.down) return send(500, { errorMessage: 'down' })
    if (req.method === 'POST') {
      const body = JSON.parse(raw)
      skipcash.requests.push({ auth: req.headers.authorization, body })
      const id = crypto.randomUUID()
      skipcash.payments[id] = { id, statusId: 0, amount: body.Amount, transactionId: body.TransactionId, payUrl: `https://skipcash.test/pay/${id}` }
      return send(200, { resultObj: skipcash.payments[id], returnCode: 200 })
    }
    const p = skipcash.payments[req.url.split('/').pop()]
    if (req.headers.authorization !== 'client-1' || !p) return send(404, { errorMessage: 'no' })
    send(200, { resultObj: p, returnCode: 200 })
  })
})

const call = async (method, url, body, tok = token, header = 'Authorization') => {
  const auth = tok ? (header === 'Authorization' ? { Authorization: `Bearer ${tok}` } : { 'X-Auth-Token': tok }) : {}
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...auth },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, data: await res.json().catch(() => null) }
}

test.before(async () => {
  fs.cpSync(path.join(ROOT, 'php'), docroot, { recursive: true })
  fs.writeFileSync(path.join(docroot, 'index.html'), '<!doctype html><title>app</title>')
  // stands in for the mail server: keeps every message, or refuses them while the file mail-down exists
  fs.writeFileSync(path.join(tmp, 'sendmail.sh'), `#!/bin/sh\n[ -e '${tmp}/mail-down' ] && exit 1\necho "X-Args: $*" >> '${tmp}/mail.txt'\ncat >> '${tmp}/mail.txt'\necho '=====' >> '${tmp}/mail.txt'\n`, { mode: 0o755 })
  await new Promise(done => gateway.listen(0, '127.0.0.1', done))
  const port = 20000 + Math.floor(Math.random() * 20000)
  php = spawn('php', ['-d', 'opcache.enable=0', '-d', `sendmail_path=${path.join(tmp, 'sendmail.sh')}`, '-S', `127.0.0.1:${port}`, '-t', docroot, path.join(ROOT, 'tools/php-router.php')], {
    env: { ...process.env, EID_TEST: '1', EID_CONFIG_FILE: path.join(tmp, 'config.php'), EID_UPLOAD_DIR: path.join(docroot, 'uploads'),
      EID_SKIPCASH_FILE: path.join(tmp, 'skipcash.php'), EID_SMTP_FILE: path.join(tmp, 'smtp.php'), EID_SKIPCASH_URL: `http://127.0.0.1:${gateway.address().port}` },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  php.stderr.on('data', d => { if (/(Fatal|Warning|Notice|Deprecated)/.test(d)) process.stderr.write(d) })
  base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 50; i++) {
    try { await fetch(base + '/api/auth/status'); return } catch { await new Promise(r => setTimeout(r, 100)) }
  }
  throw new Error('PHP server did not start')
})
test.after(() => { php.kill(); gateway.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

test('first-run installer', async () => {
  let r = await call('GET', '/api/auth/status', undefined, null)
  assert.equal(r.data.needsInstall, true)
  assert.equal((await call('GET', '/api/site', undefined, null)).status, 503)
  assert.equal((await call('GET', '/api/admin/menu', undefined, null)).status, 503)
  r = await call('POST', '/api/install', { username: 'ad', password: 'secret-pass-1', db_name: 'x', db_user: 'y' }, null)
  assert.equal(r.status, 400)
  r = await call('POST', '/api/install', { username: 'admin', password: 'secret-pass-1', db_name: 'x', db_user: 'y', db_host: '127.0.0.1', db_password: 'nope' }, null)
  assert.equal(r.status, 400, 'bad MySQL credentials are reported')
  assert.match(r.data.error, /تعذر الاتصال/)
  r = await call('POST', '/api/install', { username: 'admin', password: 'secret-pass-1', driver: 'sqlite', sqlite_file: path.join(tmp, 'db.sqlite') }, null)
  assert.equal(r.status, 200)
  assert.ok(fs.existsSync(path.join(tmp, 'config.php')))
  r = await call('POST', '/api/install', { username: 'x', password: 'secret-pass-2', driver: 'sqlite', sqlite_file: path.join(tmp, 'db2.sqlite') }, null)
  assert.equal(r.status, 403, 'installer is locked once configured')
  r = await call('GET', '/api/auth/status', undefined, null)
  assert.deepEqual([r.data.needsInstall, r.data.needsSetup], [false, false])
})

test('seeded site content', async () => {
  const { status, data } = await call('GET', '/api/site')
  assert.equal(status, 200)
  assert.equal(data.sections.length, 14, 'includes the imported donation projects, gift and cases sections')
  assert.equal(data.sections[0].type, 'hero')
  assert.equal(data.sections[0].items.length, 4)
  assert.equal(data.menu.length, 6)
  assert.equal(data.menu[0].children.length, 5, 'includes the sub-pages group')
  assert.ok(data.menu[0].children[0].children.length > 3)
  const about = data.menu[0].children.map(g => [g.label_ar, g.extra.col])
  assert.deepEqual(about[0], ['المؤسسة', 1], '"من نحن": the 4th column became the 1st')
  assert.deepEqual(about.find(g => g[0] === 'عن عيد الخيرية'), ['عن عيد الخيرية', 4], 'and the 1st became the 4th')
  assert.equal(data.settings.donate_label.ar, 'تبرع الآن')
  assert.equal(data.settings.donate_url, '/donate')
  assert.equal(data.sections[0].is_visible, true)
  assert.equal(typeof data.sections[0].id, 'number')
})

test('admin requires login', async () => {
  assert.equal((await call('GET', '/api/admin/menu', undefined, null)).status, 401)
  assert.equal((await call('GET', '/api/admin/menu', undefined, 'bad.token')).status, 401)
})

test('login, setup locked, token via either header', async () => {
  let r = await call('POST', '/api/auth/setup', { username: 'x', password: 'another-pass' }, null)
  assert.equal(r.status, 403)
  r = await call('POST', '/api/auth/login', { username: 'admin', password: 'wrong-pass' }, null)
  assert.equal(r.status, 401)
  r = await call('POST', '/api/auth/login', { username: 'admin', password: 'secret-pass-1' }, null)
  assert.equal(r.status, 200)
  token = r.data.token
  r = await call('GET', '/api/auth/status')
  assert.equal(r.data.user.username, 'admin')
  r = await call('GET', '/api/admin/menu', undefined, token, 'X-Auth-Token')
  assert.equal(r.status, 200)
})

test('menu: add, hide, reorder, delete with children', async () => {
  let r = await call('POST', '/api/admin/menu', { label_ar: 'تجربة', label_en: 'Test', url: '#t' })
  assert.equal(r.status, 200)
  const top = r.data
  r = await call('POST', '/api/admin/menu', { parent_id: top.id, label_ar: 'مجموعة', label_en: 'Group', extra: { col: 1 } })
  const group = r.data
  r = await call('POST', '/api/admin/menu', { parent_id: group.id, label_ar: 'رابط', label_en: 'Link' })
  const link = r.data
  r = await call('POST', '/api/admin/menu', { parent_id: link.id, label_ar: 'عمق', label_en: 'Too deep' })
  assert.equal(r.status, 400)

  let site = (await call('GET', '/api/site')).data
  assert.equal(site.menu.length, 7)
  await call('PUT', `/api/admin/menu/${top.id}`, { is_visible: false })
  site = (await call('GET', '/api/site')).data
  assert.equal(site.menu.length, 6)
  assert.ok(!JSON.stringify(site.menu).includes('Too deep') && !JSON.stringify(site.menu).includes('"Link"'))

  const all = (await call('GET', '/api/admin/menu')).data
  const topIds = all.filter(m => m.parent_id === null).sort((a, b) => a.sort_order - b.sort_order).map(m => m.id)
  await call('POST', '/api/admin/menu/reorder', { parent_id: null, ids: [top.id, ...topIds.filter(i => i !== top.id)] })
  await call('PUT', `/api/admin/menu/${top.id}`, { is_visible: true, label_en: 'First' })
  site = (await call('GET', '/api/site')).data
  assert.equal(site.menu[0].label_en, 'First')

  r = await call('DELETE', `/api/admin/menu/${top.id}`)
  assert.equal(r.status, 200)
  const after = (await call('GET', '/api/admin/menu')).data
  assert.ok(!after.some(m => [top.id, group.id, link.id].includes(m.id)))
})

test('sections: add, edit, hide, reorder, duplicate, delete', async () => {
  let r = await call('POST', '/api/admin/sections', { type: 'text_block', name: 'قسم جديد', content: { title: { ar: 'عنوان', en: 'Title' } }, items: [{ a: 1 }] })
  assert.equal(r.status, 200)
  const sec = r.data
  r = await call('POST', '/api/admin/sections', { type: 'Bad Type!' })
  assert.equal(r.status, 400)

  r = await call('PUT', `/api/admin/sections/${sec.id}`, { content: { title: { ar: 'معدل', en: 'Edited' } } })
  assert.equal(r.data.content.title.en, 'Edited')

  let site = (await call('GET', '/api/site')).data
  assert.equal(site.sections.at(-1).content.title.en, 'Edited')
  assert.equal(site.sections.at(-1).items.length, 1)

  const list = (await call('GET', '/api/admin/sections')).data
  await call('POST', '/api/admin/sections/reorder', { ids: [sec.id, ...list.map(s => s.id).filter(i => i !== sec.id)] })
  site = (await call('GET', '/api/site')).data
  assert.equal(site.sections[0].id, sec.id)

  await call('PUT', `/api/admin/sections/${sec.id}`, { is_visible: false })
  site = (await call('GET', '/api/site')).data
  assert.ok(!site.sections.some(s => s.id === sec.id))

  r = await call('POST', `/api/admin/sections/${sec.id}/duplicate`)
  assert.equal(r.status, 200)
  const copy = (await call('GET', `/api/admin/sections/${r.data.id}`)).data
  assert.equal(copy.items.length, 1)
  assert.equal(copy.is_visible, false)

  for (const id of [sec.id, copy.id]) assert.equal((await call('DELETE', `/api/admin/sections/${id}`)).status, 200)
  assert.equal((await call('GET', `/api/admin/sections/${sec.id}`)).status, 404)
})

test('items: add, edit, hide, reorder, delete', async () => {
  const hero = (await call('GET', '/api/admin/sections')).data.find(s => s.type === 'hero')
  let r = await call('POST', `/api/admin/sections/${hero.id}/items`, { content: { label: { ar: 'جديد', en: 'New' } } })
  const item = r.data
  const full = (await call('GET', `/api/admin/sections/${hero.id}`)).data
  assert.equal(full.items.length, 5)
  await call('POST', `/api/admin/sections/${hero.id}/items/reorder`, { ids: [item.id, ...full.items.map(i => i.id).filter(i => i !== item.id)] })
  let site = (await call('GET', '/api/site')).data
  assert.equal(site.sections.find(s => s.id === hero.id).items[0].content.label.en, 'New')
  await call('PUT', `/api/admin/items/${item.id}`, { is_visible: false })
  site = (await call('GET', '/api/site')).data
  assert.equal(site.sections.find(s => s.id === hero.id).items.length, 4)
  assert.equal((await call('DELETE', `/api/admin/items/${item.id}`)).status, 200)
})

test('donation details page for a campaign', async () => {
  const site = (await call('GET', '/api/site', undefined, null)).data
  const sec = site.sections.find(s => s.type === 'campaigns')
  const [first, second] = sec.items
  let r = await call('GET', `/api/donate/${first.id}`, undefined, null)
  assert.equal(r.status, 200)
  assert.equal(r.data.campaign.id, first.id)
  assert.equal(r.data.campaign.content.name.ar, first.content.name.ar)
  assert.equal(r.data.section.content.currency, 'QAR')
  assert.deepEqual(r.data.related.map(i => i.id), sec.items.slice(1).map(i => i.id))
  assert.ok(r.data.menu.length > 0 && r.data.settings.site_name)
  assert.equal(typeof r.data.donate_action_url, 'string')
  // hidden campaigns and non-campaign items have no donation page
  await call('PUT', `/api/admin/items/${second.id}`, { is_visible: false })
  assert.equal((await call('GET', `/api/donate/${second.id}`, undefined, null)).status, 404)
  assert.ok(!(await call('GET', `/api/donate/${first.id}`, undefined, null)).data.related.some(i => i.id === second.id))
  await call('PUT', `/api/admin/items/${second.id}`, { is_visible: true })
  const hero = site.sections.find(s => s.type === 'hero')
  assert.equal((await call('GET', `/api/donate/${hero.items[0].id}`, undefined, null)).status, 404)
  assert.equal((await call('GET', '/api/donate/999999', undefined, null)).status, 404)
  // the campaign section's payment link wins over the hero's
  await call('PUT', `/api/admin/sections/${sec.id}`, { content: { ...sec.content, donate_action_url: 'https://pay.example/c' } })
  assert.equal((await call('GET', `/api/donate/${first.id}`, undefined, null)).data.donate_action_url, 'https://pay.example/c')
  await call('PUT', `/api/admin/sections/${sec.id}`, { content: sec.content })
})

test('news details page for a news item', async () => {
  const site = (await call('GET', '/api/site', undefined, null)).data
  const sec = site.sections.find(s => s.type === 'media')
  const [first, second] = sec.items
  let r = await call('GET', `/api/news/${first.id}`, undefined, null)
  assert.equal(r.status, 200)
  assert.equal(r.data.news.id, first.id)
  assert.equal(r.data.news.content.title.ar, first.content.title.ar)
  assert.equal(r.data.section.content.anchor, sec.content.anchor)
  assert.equal(r.data.section.page_slug, null)
  assert.deepEqual(r.data.related.map(i => i.id), sec.items.slice(1).map(i => i.id))
  assert.ok(r.data.menu.length > 0 && r.data.settings.site_name)
  // hidden news and items of other sections have no news page
  await call('PUT', `/api/admin/items/${second.id}`, { is_visible: false })
  assert.equal((await call('GET', `/api/news/${second.id}`, undefined, null)).status, 404)
  assert.ok(!(await call('GET', `/api/news/${first.id}`, undefined, null)).data.related.some(i => i.id === second.id))
  await call('PUT', `/api/admin/items/${second.id}`, { is_visible: true })
  const hero = site.sections.find(s => s.type === 'hero')
  assert.equal((await call('GET', `/api/news/${hero.items[0].id}`, undefined, null)).status, 404)
  assert.equal((await call('GET', '/api/news/999999', undefined, null)).status, 404)
  // the news page's cards open their own details page; other card sections don't
  const news = (await call('GET', '/api/page/news', undefined, null)).data
  const cards = news.sections.find(s => s.type === 'cards')
  assert.equal(cards.content.open_details, true)
  r = await call('GET', `/api/news/${cards.items[0].id}`, undefined, null)
  assert.equal(r.status, 200)
  assert.equal(r.data.section.page_slug, 'news')
  assert.equal(r.data.related.length, 3)
  const awards = (await call('GET', '/api/page/awards', undefined, null)).data.sections.find(s => s.type === 'cards')
  assert.equal((await call('GET', `/api/news/${awards.items[0].id}`, undefined, null)).status, 404)
})

test('donations page lists every visible campaign', async () => {
  const site = (await call('GET', '/api/site', undefined, null)).data
  const secs = site.sections.filter(s => s.type === 'campaigns')
  const imported = secs.find(s => s.content.listing_only)
  assert.ok(imported, 'the donation projects were imported once')
  assert.equal(imported.items.length, 8)
  assert.equal(imported.items[0].content.name.ar, 'زكاة المال')
  let r = await call('GET', '/api/donations', undefined, null)
  assert.equal(r.status, 200)
  assert.ok(r.data.menu.length > 0 && r.data.settings.site_name)
  assert.deepEqual(r.data.donations.map(g => g.id), secs.map(s => s.id))
  assert.equal(r.data.donations.reduce((n, g) => n + g.items.length, 0), secs.reduce((n, s) => n + s.items.length, 0))
  assert.equal(typeof r.data.donations[0].donate_action_url, 'string')
  // the imported projects open their own details page
  assert.equal((await call('GET', `/api/donate/${imported.items[0].id}`, undefined, null)).status, 200)
  // hidden items and sections drop out
  const item = imported.items[0]
  await call('PUT', `/api/admin/items/${item.id}`, { is_visible: false })
  r = await call('GET', '/api/donations', undefined, null)
  assert.ok(!r.data.donations.find(g => g.id === imported.id).items.some(i => i.id === item.id))
  await call('PUT', `/api/admin/items/${item.id}`, { is_visible: true })
  await call('PUT', `/api/admin/sections/${imported.id}`, { is_visible: false })
  r = await call('GET', '/api/donations', undefined, null)
  assert.ok(!r.data.donations.some(g => g.id === imported.id))
  await call('PUT', `/api/admin/sections/${imported.id}`, { is_visible: true })
})

test('gift page («أغلى هدية») and its home-page section', async () => {
  const site = (await call('GET', '/api/site', undefined, null)).data
  const i = site.sections.findIndex(s => s.type === 'gift')
  assert.ok(i > 0, 'the gift section was added to the home page')
  assert.equal(site.sections[i - 1].type, 'campaigns', 'right after the first campaigns section')
  assert.equal(site.sections.filter(s => s.type === 'gift').length, 1)
  const gift = site.sections[i]
  assert.equal(gift.content.button_url, '/gift')
  assert.equal(gift.items.length, 6)
  let r = await call('GET', '/api/gift', undefined, null)
  assert.equal(r.status, 200)
  assert.equal(r.data.gift.id, gift.id)
  assert.equal(r.data.gift.items[0].content.name.ar, 'زواج')
  assert.ok(r.data.menu.length > 0 && r.data.settings.site_name)
  const donations = (await call('GET', '/api/donations', undefined, null)).data.donations
  assert.deepEqual(r.data.donations.map(g => g.id), donations.map(g => g.id), 'the gift projects are the donations page projects')
  assert.equal(typeof r.data.donate_action_url, 'string')
  // hiding the home-page section keeps the gift page working
  await call('PUT', `/api/admin/sections/${gift.id}`, { is_visible: false })
  assert.ok(!(await call('GET', '/api/site', undefined, null)).data.sections.some(s => s.type === 'gift'))
  assert.equal((await call('GET', '/api/gift', undefined, null)).status, 200)
  await call('PUT', `/api/admin/sections/${gift.id}`, { is_visible: true })
  // the section's own payment link wins
  await call('PUT', `/api/admin/sections/${gift.id}`, { content: { ...gift.content, donate_action_url: 'https://pay.example.com/gift' } })
  assert.equal((await call('GET', '/api/gift', undefined, null)).data.donate_action_url, 'https://pay.example.com/gift')
  await call('PUT', `/api/admin/sections/${gift.id}`, { content: gift.content })
})

test('sub-pages imported from the old website', async () => {
  let r = await call('GET', '/api/page/about', undefined, null)
  assert.equal(r.status, 200)
  assert.equal(r.data.page.title_ar, 'عن المؤسسة')
  assert.ok(r.data.sections.length >= 2)
  assert.ok(r.data.menu.length > 0 && r.data.settings.donate_label, 'sub-pages get the header and footer data too')
  assert.equal((await call('GET', '/api/page/organizational-structure', undefined, null)).status, 404, 'empty pages are imported hidden')
  assert.equal((await call('GET', '/api/page/no-such-page', undefined, null)).status, 404)
  assert.equal((await call('GET', '/api/site', undefined, null)).data.sections.length, 14, 'home page keeps only its own sections')
  const docs = (await call('GET', '/api/page/governance-policies', undefined, null)).data.sections[0]
  assert.equal(docs.type, 'documents')
  assert.equal(docs.items.length, 8)

  const site = (await call('GET', '/api/site', undefined, null)).data
  const flat = []
  const walk = l => l.forEach(m => { flat.push(m); walk(m.children || []) })
  walk(site.menu)
  const url = label => flat.find(m => m.label_ar === label)?.url
  assert.equal(url('الإبلاغ'), '/page/whistleblowing')
  assert.equal(url('اتصل بنا'), '/page/contact')
  assert.equal(url('مركز ضيوف قطر'), '/page/qatar-guests-center')
  assert.equal(url('مركز حفظ النعمة'), 'http://hifzalnaema.com/')
  assert.equal(url('الهيكل التنظيمي'), '#', 'hidden pages are not linked')
  assert.equal(url('الرؤية والرسالة'), '/page/vision-mission', 'pages missing from the menu get a new group')
  assert.equal(site.menu[0].extra.featured.url, '/page/about')
  assert.equal(site.settings.footer_columns[0].links[0].url, '/page/about')
  assert.equal(site.settings.topbar_links.find(l => l.label.ar === 'تواصل معنا').url, '/page/contact')
  assert.equal(site.sections.find(s => s.type === 'centers').items[1].content.url, '/page/qatar-guests-center')
  assert.equal(site.sections.find(s => s.type === 'governance').content.button_url, '/page/governance-policies')
  assert.equal(url('قصص نجاح'), '/page/success-stories')
  assert.equal(site.sections.find(s => s.type === 'story').content.button_url, '/page/success-stories')
  assert.equal(url('الزكاة'), '/donate?q=زكاة', 'areas of giving open the donations page searched for them')
  assert.equal(url('الوقف الخيري'), '#', 'no endowment campaign yet, so the link stays empty (hidden on the site)')
  assert.equal(url('تطبيقاتنا').startsWith('https://apps.apple.com/'), true)
  assert.equal(site.sections.find(s => s.type === 'gates').content.button_url, '/donate')
  assert.ok(site.sections.filter(s => s.type === 'campaigns').every(s => s.items.every(i => !i.content.url)), 'campaign cards keep opening their own page')

  const pages = (await call('GET', '/api/admin/pages')).data
  assert.equal(pages.length, require('../tools/pages.js').length)
  assert.ok(pages.every(p => p.section_count > 0))
})

test('existing database is upgraded once, without touching its content', () => {
  const file = path.join(tmp, 'old.sqlite')
  const script = `
    require ${JSON.stringify(path.join(ROOT, 'php/api/db.php'))};
    $pdo = db();
    foreach (eid_ddl('sqlite') as $st) if (strpos($st, 'TABLE IF NOT EXISTS pages ') === false) $pdo->exec($st);
    $pdo->exec("INSERT INTO settings (k, v) VALUES ('site', '{\\"footer_columns\\":[{\\"links\\":[{\\"label\\":{\\"ar\\":\\"الحوكمة\\"},\\"url\\":\\"#\\"}]}]}')");
    $pdo->exec("INSERT INTO sections (type, name, content) VALUES ('text_block', 'live', '{}')");
    $pdo->exec("INSERT INTO menu_items (parent_id, label_ar, url) VALUES (NULL, 'من نحن', '')");
    $pdo->exec("INSERT INTO menu_items (parent_id, label_ar, url) VALUES (1, 'الإبلاغ', '#')");
    $pdo->exec("INSERT INTO menu_items (parent_id, label_ar, url) VALUES (1, 'اتصل بنا', 'https://example.com/contact')");
    $pdo->exec("INSERT INTO admins (username, password_hash) VALUES ('owner', 'x')");
    eid_ensure_schema();
    eid_ensure_schema();
    q("DELETE FROM pages WHERE slug = 'about'");
    eid_ensure_schema();
    echo json_encode([
      'home' => q('SELECT COUNT(*) AS n FROM sections WHERE page_id IS NULL')[0]['n'],
      'pages' => q('SELECT COUNT(*) AS n FROM pages')[0]['n'],
      'about' => count(q("SELECT id FROM pages WHERE slug = 'about'")),
      'report' => q("SELECT url FROM menu_items WHERE label_ar = 'الإبلاغ'")[0]['url'],
      'contact' => q("SELECT url FROM menu_items WHERE label_ar = 'اتصل بنا'")[0]['url'],
      'footer' => get_setting('site')['footer_columns'][0]['links'][0]['url'],
      'group' => count(q("SELECT id FROM menu_items WHERE label_ar = 'المؤسسة'")),
      'projects' => count(q("SELECT id FROM sections WHERE type = 'campaigns'")),
      'donate' => get_setting('site')['donate_url'],
      'gift' => count(q("SELECT id FROM sections WHERE type = 'gift'")),
      'owner' => q("SELECT role, is_active FROM admins WHERE username = 'owner'")[0],
    ]);`
  const out = require('node:child_process').execFileSync('php', ['-r', script], { env: { ...process.env, EID_DB_DRIVER: 'sqlite', EID_SQLITE_FILE: file } })
  const res = JSON.parse(out)
  assert.equal(Number(res.home), 4, 'the live home-page section is kept, the gift and cases sections are added once, and nothing is re-seeded')
  assert.equal(res.projects, 1, 'donation projects are imported once')
  assert.equal(res.donate, '/donate', 'the header donate button opens the donations page')
  assert.equal(res.gift, 1, 'the gift section is added once')
  assert.equal(Number(res.pages), require('../tools/pages.js').length - 1)
  assert.equal(res.about, 0, 'a page deleted by the owner does not come back')
  assert.equal(res.report, '/page/whistleblowing', 'placeholder menu links point at their page')
  assert.equal(res.contact, 'https://example.com/contact', 'links the owner set are kept')
  assert.equal(res.footer, '/page/governance-policies')
  assert.equal(Number(res.group), 1, 'menu group added once for pages not yet in the menu')
  assert.deepEqual([res.owner.role, Number(res.owner.is_active)], ['manager', 1], 'existing accounts become managers')
})

test('the cases section gets its own background once', () => {
  const script = `define('X', 1); class HttpError extends Exception {} require '${path.join(ROOT, 'php/api/db.php')}';
    eid_ensure_schema();
    $bg = function ($set = null) {
      $r = q("SELECT id, content FROM sections WHERE type = 'cases'")[0];
      $c = jparse($r['content']);
      if ($set) q('UPDATE sections SET content = ? WHERE id = ?', [jenc(['bg' => $set] + $c), (int)$r['id']]);
      return [$c['bg'], $c['title']['ar']];
    };
    $out = [$bg('cream')];
    q("DELETE FROM settings WHERE k = 'cases_bg'"); // as on the live site
    eid_ensure_schema(); $out[] = $bg('cream');
    eid_ensure_schema(); $out[] = $bg(); // the owner's own choice after it
    echo json_encode($out);`
  const out = require('node:child_process').execFileSync('php', ['-r', script], { env: { ...process.env, EID_DB_DRIVER: 'sqlite', EID_SQLITE_FILE: path.join(tmp, 'cases-bg.sqlite') } })
  assert.deepEqual(JSON.parse(out), [['warm', 'حالات تراحم'], ['warm', 'حالات تراحم'], ['cream', 'حالات تراحم']])
})

test('a database linked before the success-stories page gets it once', () => {
  const file = path.join(tmp, 'linked.sqlite')
  const script = `
    require ${JSON.stringify(path.join(ROOT, 'php/api/db.php'))};
    $pdo = db();
    foreach (eid_ddl('sqlite') as $st) $pdo->exec($st);
    eid_add_column($pdo, 'sections', 'page_id', 'INT NULL');
    foreach (['pages_imported', 'pages_linked', 'donations_imported', 'gift_added'] as $k) q("INSERT INTO settings (k, v) VALUES (?, '1')", [$k]);
    $pdo->exec("INSERT INTO settings (k, v) VALUES ('site', '{}')");
    $pdo->exec("INSERT INTO pages (slug, title_ar, title_en, is_visible, content) VALUES ('about', 'عن', 'About', 1, '{}')");
    $pdo->exec("INSERT INTO sections (type, name, content) VALUES ('story', 'story', '{\\"button\\":{\\"ar\\":\\"اقرأ القصة\\"},\\"button_url\\":\\"#\\"}')");
    $pdo->exec("INSERT INTO menu_items (parent_id, label_ar, url) VALUES (NULL, 'من نحن', '')");
    $pdo->exec("INSERT INTO menu_items (parent_id, label_ar, url) VALUES (1, 'قصص نجاح', '#')");
    $pdo->exec("INSERT INTO menu_items (parent_id, label_ar, url) VALUES (1, 'الزكاة', '#')");
    eid_ensure_schema();
    q("UPDATE menu_items SET url = '#' WHERE label_ar = 'قصص نجاح'");
    eid_ensure_schema();
    echo json_encode([
      'pages' => count(q("SELECT id FROM pages WHERE slug = 'success-stories'")),
      'menu' => q("SELECT url FROM menu_items WHERE label_ar = 'قصص نجاح'")[0]['url'],
      'zakat' => q("SELECT url FROM menu_items WHERE label_ar = 'الزكاة'")[0]['url'],
      'story' => jparse(q("SELECT content FROM sections WHERE type = 'story'")[0]['content'])['button_url'],
      'group' => count(q("SELECT id FROM menu_items WHERE label_ar = 'المؤسسة'")),
    ]);`
  const res = JSON.parse(require('node:child_process').execFileSync('php', ['-r', script], { env: { ...process.env, EID_DB_DRIVER: 'sqlite', EID_SQLITE_FILE: file } }))
  assert.equal(res.pages, 1)
  assert.equal(res.menu, '#', 'linked once: a link the owner clears later stays cleared')
  assert.equal(res.zakat, '#', 'no zakat campaign in this database, so it is not linked')
  assert.equal(res.story, '/page/success-stories')
  assert.equal(res.group, 0, 'no extra menu group on the second pass')
})

test('sample contact and licence texts are replaced once, the owner\'s own stay', () => {
  const script = `
    require ${JSON.stringify(path.join(ROOT, 'php/api/db.php'))};
    eid_ensure_schema();
    $old = ['phone' => '+974 4000 0000', 'email' => 'owner@example.org', 'license' => ['ar' => 'مرخصة من وزارة التنمية الاجتماعية والأسرة — دولة قطر | رقم الترخيص: 001/2010', 'en' => 'Licensed by Ministry of Social Development & Family — Qatar | License No: 001/2010']];
    q("UPDATE settings SET v = ? WHERE k = 'site'", [jenc($old)]);
    q("UPDATE sections SET content = ? WHERE id = 1", [jenc(['secure_note' => ['ar' => 'دفع آمن — مرخص من وزارة التنمية الاجتماعية والأسرة'], 'n' => 'رقم الترخيص: KH/2024/012'])]);
    q("DELETE FROM settings WHERE k = 'org_details_updated'");
    eid_ensure_schema();
    $site = jparse(q("SELECT v FROM settings WHERE k = 'site'")[0]['v']);
    $sec = jparse(q("SELECT content FROM sections WHERE id = 1")[0]['content']);
    q("UPDATE settings SET v = ? WHERE k = 'site'", [jenc($old)]);
    eid_ensure_schema();
    echo json_encode([$site, $sec, jparse(q("SELECT v FROM settings WHERE k = 'site'")[0]['v'])['phone']]);`
  const out = require('node:child_process').execFileSync('php', ['-r', script], { env: { ...process.env, EID_DB_DRIVER: 'sqlite', EID_SQLITE_FILE: path.join(tmp, 'org.sqlite') } })
  const [site, sec, again] = JSON.parse(out)
  assert.deepEqual([site.phone, site.email], ['+974 4040 5555', 'owner@example.org'])
  assert.equal(site.license.ar, 'مرخصة من هيئة تنظيم الأعمال الخيرية — دولة قطر | رقم قيد المنشأة: 00005903')
  assert.equal(site.license.en, 'Licensed by the Regulatory Authority for Charitable Activities — Qatar | Establishment Registration No: 00005903')
  assert.deepEqual(sec, { secure_note: { ar: 'دفع آمن — مرخص من هيئة تنظيم الأعمال الخيرية' }, n: 'رقم الترخيص: KH/2024/012' })
  assert.equal(again, '+974 4000 0000', 'runs once')
})

test('volunteer and partnership pages with forms', async () => {
  const site = (await call('GET', '/api/site', undefined, null)).data
  const join = site.sections.find(s => s.type === 'join')
  assert.deepEqual(join.items.map(i => i.content.url), ['#donate', '/page/volunteer', '/page/partnerships'], '«كن جزءًا من الأثر» cards open the new pages')
  assert.equal(site.settings.topbar_links.find(l => l.label.ar === 'تطوع معنا').url, '/page/volunteer')

  const page = (await call('GET', '/api/page/volunteer', undefined, null)).data
  const form = page.sections.find(s => s.type === 'form')
  assert.ok(form && form.items.length >= 5)
  const id = label => form.items.find(i => i.content.label.ar === label).id
  const good = { [id('الاسم الكامل')]: 'أحمد علي', [id('رقم الجوال')]: '+974 5555 1234', [id('البريد الإلكتروني')]: 'a@example.com', [id('الجنس')]: 'ذكر',
    [id('المجالات التي تفضلها')]: ['الحملات الموسمية', 'غير موجود'] }
  let r = await call('POST', `/api/forms/${form.id}`, { fields: { ...good, [id('الاسم الكامل')]: '' } }, null)
  assert.equal(r.status, 400)
  assert.match(r.data.error, /الاسم الكامل/)
  r = await call('POST', `/api/forms/${form.id}`, { fields: { ...good, [id('البريد الإلكتروني')]: 'not-an-email' } }, null)
  assert.equal(r.status, 400)
  r = await call('POST', `/api/forms/${form.id}`, { fields: { ...good, [id('الجنس')]: 'آخر' } }, null)
  assert.equal(r.status, 400, 'select answers must be one of the options')
  r = await call('POST', `/api/forms/${form.id}`, { fields: good, website: 'spam' }, null)
  assert.equal(r.status, 200, 'bots that fill the hidden field get a quiet ok')
  r = await call('POST', `/api/forms/${form.id}`, { fields: good }, null)
  assert.equal(r.status, 200)
  const home = site.sections.find(s => s.type === 'hero')
  assert.equal((await call('POST', `/api/forms/${home.id}`, { fields: good }, null)).status, 404, 'only form sections take entries')

  assert.equal((await call('GET', '/api/admin/entries', undefined, null)).status, 401)
  let list = (await call('GET', '/api/admin/entries')).data
  assert.equal(list.entries.length, 1)
  assert.equal(list.unread, 1)
  const e = list.entries[0]
  assert.equal(e.form_name, 'سجّل متطوعًا')
  assert.equal(e.page, 'تطوع معنا')
  assert.equal(e.fields.find(f => f.label === 'المجالات التي تفضلها').value, 'الحملات الموسمية', 'unknown choices are dropped')
  assert.equal((await call('PUT', `/api/admin/entries/${e.id}`, { is_read: true })).data.is_read, true)
  assert.equal((await call('GET', '/api/admin/entries')).data.unread, 0)

  await call('PUT', `/api/admin/sections/${form.id}`, { is_visible: false })
  assert.equal((await call('POST', `/api/forms/${form.id}`, { fields: good }, null)).status, 404, 'a hidden form takes no entries')
  await call('PUT', `/api/admin/sections/${form.id}`, { is_visible: true })
  assert.equal((await call('DELETE', `/api/admin/entries/${e.id}`)).status, 200)
  assert.equal((await call('GET', '/api/admin/entries')).data.entries.length, 0)

  const partner = (await call('GET', '/api/page/partnerships', undefined, null)).data
  assert.ok(partner.sections.some(s => s.type === 'form'))
})

test('a database upgraded before the volunteer pages gets them and their links once', () => {
  const file = path.join(tmp, 'involved.sqlite')
  const script = `
    require ${JSON.stringify(path.join(ROOT, 'php/api/db.php'))};
    $pdo = db();
    foreach (eid_ddl('sqlite') as $st) $pdo->exec($st);
    eid_add_column($pdo, 'sections', 'page_id', 'INT NULL');
    foreach (['pages_imported', 'pages_imported_2', 'pages_linked', 'pages_linked_2', 'donations_imported', 'gift_added'] as $k) q("INSERT INTO settings (k, v) VALUES (?, '1')", [$k]);
    $pdo->exec("INSERT INTO settings (k, v) VALUES ('site', '{\\"footer_columns\\":[{\\"title\\":{\\"ar\\":\\"شارك\\"},\\"links\\":[{\\"label\\":{\\"ar\\":\\"كن شريكًا\\"},\\"url\\":\\"#\\"}]}]}')");
    $pdo->exec("INSERT INTO pages (slug, title_ar, title_en, is_visible, content) VALUES ('about', 'عن', 'About', 1, '{}')");
    $pdo->exec("INSERT INTO sections (type, name, content) VALUES ('join', 'join', '{}')");
    $pdo->exec("INSERT INTO section_items (section_id, content) VALUES (1, '{\\"title\\":{\\"ar\\":\\"تطوع\\"},\\"url\\":\\"#\\"}')");
    $pdo->exec("INSERT INTO section_items (section_id, content) VALUES (1, '{\\"title\\":{\\"ar\\":\\"تبرع\\"},\\"url\\":\\"/my-link\\"}')");
    eid_ensure_schema();
    q("DELETE FROM pages WHERE slug = 'partnerships'");
    eid_ensure_schema();
    echo json_encode([
      'volunteer' => count(q("SELECT id FROM pages WHERE slug = 'volunteer'")),
      'partnerships' => count(q("SELECT id FROM pages WHERE slug = 'partnerships'")),
      'forms' => count(q("SELECT s.id FROM sections s JOIN pages p ON p.id = s.page_id WHERE s.type = 'form'")),
      'cards' => array_map(function ($r) { return jparse($r['content'])['url']; }, q('SELECT content FROM section_items WHERE section_id = 1 ORDER BY id')),
      'footer' => jparse(q("SELECT v FROM settings WHERE k = 'site'")[0]['v'])['footer_columns'][0]['links'][0]['url'],
      'other' => count(q("SELECT id FROM pages WHERE slug = 'goals'")),
    ]);`
  const res = JSON.parse(require('node:child_process').execFileSync('php', ['-r', script], { env: { ...process.env, EID_DB_DRIVER: 'sqlite', EID_SQLITE_FILE: file } }))
  assert.equal(res.volunteer, 1)
  assert.equal(res.partnerships, 0, 'a page the owner deletes does not come back')
  assert.equal(res.forms, 1)
  assert.deepEqual(res.cards, ['/page/volunteer', '/my-link'], 'only placeholder links are filled')
  assert.equal(res.footer, '/page/partnerships')
  assert.equal(res.other, 0, 'only the two new pages are imported')
})

test('pages: add, edit, sections, hide, reorder, delete', async () => {
  let r = await call('POST', '/api/admin/pages', { title_ar: 'صفحة', title_en: 'Page', slug: ' My New Page! ', content: { subtitle: { ar: 'وصف', en: 'Desc' } } })
  assert.equal(r.status, 200)
  const pg = r.data
  assert.equal(pg.slug, 'my-new-page')
  assert.equal((await call('POST', '/api/admin/pages', { title_ar: 'x', slug: 'my-new-page' })).status, 409)
  assert.equal((await call('POST', '/api/admin/pages', { title_ar: 'x', slug: 'عربي' })).status, 400)
  assert.equal((await call('PUT', `/api/admin/pages/${pg.id}`, { slug: 'about' })).status, 409)

  r = await call('POST', '/api/admin/sections', { type: 'text_block', name: 'نص', content: { title: { ar: 'أ', en: 'A' } }, page_id: pg.id })
  assert.equal(r.data.page_id, pg.id)
  const sec = r.data
  assert.equal((await call('POST', '/api/admin/sections', { type: 'text_block', page_id: 999999 })).status, 404)
  assert.deepEqual((await call('GET', `/api/admin/sections?page=${pg.id}`)).data.map(s => s.id), [sec.id])
  assert.ok(!(await call('GET', '/api/admin/sections')).data.some(s => s.id === sec.id), 'home list excludes sub-page sections')
  r = await call('POST', `/api/admin/sections/${sec.id}/duplicate`)
  assert.equal(r.data.page_id, pg.id, 'a copy stays on the same page')

  r = await call('GET', '/api/page/My-New-Page', undefined, null)
  assert.equal(r.status, 200)
  assert.equal(r.data.sections.length, 1, 'hidden copy is not public')
  assert.equal(r.data.page.content.subtitle.en, 'Desc')

  r = await call('PUT', `/api/admin/pages/${pg.id}`, { title_ar: 'معدلة', slug: 'renamed' })
  assert.equal(r.data.title_ar, 'معدلة')
  assert.equal(r.data.content.subtitle.ar, 'وصف', 'content kept when not sent')
  assert.equal((await call('GET', '/api/page/my-new-page', undefined, null)).status, 404)
  await call('PUT', `/api/admin/pages/${pg.id}`, { is_visible: false })
  assert.equal((await call('GET', '/api/page/renamed', undefined, null)).status, 404)

  const ids = (await call('GET', '/api/admin/pages')).data.map(p => p.id)
  await call('POST', '/api/admin/pages/reorder', { ids: [pg.id, ...ids.filter(i => i !== pg.id)] })
  assert.equal((await call('GET', '/api/admin/pages')).data[0].id, pg.id)

  assert.equal((await call('DELETE', `/api/admin/pages/${pg.id}`)).status, 200)
  assert.equal((await call('GET', `/api/admin/sections/${sec.id}`)).status, 404, 'deleting a page deletes its sections')
  assert.equal((await call('GET', '/api/admin/pages', undefined, null)).status, 401)
})

test('PDF upload', async () => {
  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64')
  let r = await call('POST', '/api/admin/upload', { filename: 'تقرير 2020.pdf', data: pdf })
  assert.equal(r.status, 200)
  assert.match(r.data.url, /\.pdf$/)
  assert.equal((await fetch(base + r.data.url)).status, 200)
  r = await call('POST', '/api/admin/upload', { filename: 'fake.pdf', data: 'data:application/pdf;base64,' + Buffer.from('<html>').toString('base64') })
  assert.equal(r.status, 400)
})

test('SkipCash payments', async () => {
  const file = path.join(tmp, 'skipcash.php')
  const config = (mode, over = {}) => {
    const c = { mode, client_id: 'client-1', key_id: 'key-1', key_secret: 'secret-1', webhook_key: 'hook-1', ...over }
    fs.writeFileSync(file, `<?php\nreturn [${Object.entries(c).map(([k, v]) => `'${k}' => '${v}'`).join(', ')}];\n`)
  }
  const hero = async headers => (await (await fetch(base + '/api/site', { headers })).json()).sections.find(s => s.type === 'hero').content.donate_action_url
  const gw = async () => (await call('GET', '/api/admin/donations')).data.gateway
  const donor = { first_name: 'أحمد', last_name: 'علي, #1', phone: '٥٥٥٥ 1234', amount: 100 }
  const pay = (over = {}) => call('POST', '/api/pay', { ...donor, ...over }, null)
  const status = qs => call('GET', `/api/pay/status?${qs}`, undefined, null)
  const sign = (b, key = 'hook-1') => crypto.createHmac('sha256', key).update(['PaymentId', 'Amount', 'StatusId', 'TransactionId', 'VisaId'].filter(k => b[k]).map(k => `${k}=${b[k]}`).join(',')).digest('base64')
  const hook = async (b, key) => (await fetch(base + '/api/pay/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: sign(b, key) }, body: JSON.stringify(b) })).status

  // off, broken, incomplete and sandbox settings never open payments to visitors, nor break the site
  assert.equal(await hero(), '')
  assert.equal((await gw()).state, 'missing')
  assert.equal((await pay()).status, 503)
  fs.writeFileSync(file, "<?php return ['mode' => 'live;")
  assert.equal(await hero(), '')
  assert.equal((await gw()).state, 'broken')
  config('live', { webhook_key: '' })
  assert.deepEqual((await gw()).missing, ['webhook_key'])
  assert.equal((await pay()).status, 503)
  config('sandbox')
  assert.equal(await hero(), '')
  assert.equal((await pay()).status, 503)
  assert.equal(await hero({ Cookie: 'eid_pay_test=1' }), '/pay', 'the owner can test')
  config('live')
  assert.equal(await hero(), '/pay')
  const groups = (await call('GET', '/api/donations', undefined, null)).data.donations
  assert.equal(groups[0].donate_action_url, '/pay')
  assert.ok(!JSON.stringify((await call('GET', '/api/admin/donations')).data).includes('secret-1'), 'keys stay on the server')

  // creating a payment
  const [a, b] = groups[0].items
  const items = [{ id: a.id, amount: 60 }, { id: 'general:زكاة', amount: 40 }]
  assert.equal((await pay({ items: [{ id: a.id, amount: 1 }] })).status, 400, 'lines must add up to the total')
  assert.equal((await pay({ items: [{ id: a.id, amount: 160 }, { id: b.id, amount: -60 }] })).status, 400)
  assert.equal((await pay({ items: [{ id: 999999, amount: 100 }] })).status, 404)
  assert.equal((await pay({ amount: 0 })).status, 400)
  assert.equal((await pay({ type: 'monthly' })).status, 400)
  assert.equal((await pay({ phone: '01001234567' })).status, 400, 'a foreign number needs its country code')
  assert.equal(skipcash.requests.length, 0)
  let r = await pay({ items })
  assert.equal(r.status, 200)
  assert.match(r.data.pay_url, /^https:\/\/skipcash\.test\/pay\//)
  const { auth, body } = skipcash.requests[0]
  const r0 = await pay({ items: [{ id: a.id, amount: 60 }, { id: 'general', amount: 40 }], category: 'مشروع | تبرع عام' })
  const lines = (await status(`ref=${r0.data.ref}`)).data.items.map(i => i.name)
  assert.equal(lines[1], 'تبرع عام', 'not the names of the whole cart')
  const r1 = await pay({ category: 'تبرع عام' })
  assert.equal((await status(`ref=${r1.data.ref}`)).data.items[0].name, 'تبرع عام')
  assert.deepEqual([body.Amount, body.FirstName, body.LastName, body.Phone, body.TransactionId], ['100.00', 'أحمد', 'علي', '+97455551234', r.data.ref])
  assert.equal(auth, crypto.createHmac('sha256', 'secret-1').update(['Uid', 'KeyId', 'Amount', 'FirstName', 'LastName', 'Phone', 'Email', 'TransactionId'].map(k => `${k}=${body[k]}`).join(',')).digest('base64'))
  assert.match(body.WebhookUrl, /^https:.*\/api\/pay\/webhook$/)
  const ref = r.data.ref
  const id = r.data.pay_url.split('/').pop()

  // webhook: only a valid signature counts, and paid is final
  const ev = { PaymentId: id, Amount: '100.00', StatusId: 2, TransactionId: ref, Custom1: null, VisaId: 'v1' }
  assert.equal(await hook(ev, 'wrong'), 401)
  assert.equal((await status(`ref=${ref}`)).data.status, 'pending')
  assert.equal(await hook({ ...ev, StatusId: 4, PaymentId: crypto.randomUUID() }), 200)
  assert.equal(await hook(ev), 200, 'paid after a failed try')
  assert.equal(await hook({ ...ev, StatusId: 3 }), 200)
  assert.equal(await hook({ ...ev, TransactionId: 'EIDUNKNOWN' }), 200)
  r = await status(`id=${id}`)
  assert.equal(r.data.status, 'paid')
  assert.equal(r.data.items.length, 2)
  assert.ok(!JSON.stringify(r.data).includes('5555'), 'no personal details')

  // no webhook: the return page asks SkipCash, also when a retry gave the payment a new id
  r = await pay()
  const id2 = r.data.pay_url.split('/').pop()
  assert.equal((await status(`id=${id2}`)).data.status, 'pending')
  const retry = crypto.randomUUID()
  skipcash.payments[retry] = { ...skipcash.payments[id2], id: retry, statusId: 2, visaId: 'v2' }
  assert.equal((await status(`id=${retry}`)).data.status, 'paid')
  // someone else's paid payment doesn't pay for this donation
  r = await pay()
  assert.equal((await status(`ref=${r.data.ref}&id=${retry}`)).data.status, 'pending')
  // an amount that differs is kept for review
  const id3 = r.data.pay_url.split('/').pop()
  Object.assign(skipcash.payments[id3], { statusId: 2, amount: '1.00' })
  assert.equal((await status(`id=${id3}`)).data.status, 'pending')
  assert.equal((await status(`id=${crypto.randomUUID()}`)).status, 404)

  skipcash.down = true
  assert.equal((await pay()).status, 502)
  skipcash.down = false

  // admin
  assert.equal((await call('GET', '/api/admin/donations', undefined, null)).status, 401)
  const list = (await call('GET', '/api/admin/donations')).data
  assert.deepEqual([list.paid_count, list.paid_total], [2, 200])
  assert.deepEqual(list.donations.map(d => d.status), ['failed', 'review', 'paid', 'pending', 'pending', 'paid'])
  r = await pay()
  Object.assign(skipcash.payments[r.data.pay_url.split('/').pop()], { statusId: 3 })
  const last = (await call('GET', '/api/admin/donations')).data.donations[0]
  assert.equal((await call('POST', `/api/admin/donations/${last.id}/check`)).data.status, 'canceled')
  fs.rmSync(file)
})

test('donation receipts', async () => {
  const file = path.join(tmp, 'skipcash.php')
  const config = mode => fs.writeFileSync(file, `<?php\nreturn ['mode' => '${mode}', 'client_id' => 'client-1', 'key_id' => 'key-1', 'key_secret' => 'secret-1', 'webhook_key' => 'hook-1'];\n`)
  const mails = () => {
    const f = path.join(tmp, 'mail.txt')
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('=====\n').filter(Boolean).map(raw => ({
      raw, text: raw.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/).slice(1).map(p => Buffer.from(p.split('--eid-')[0], 'base64').toString()).join('\n'),
    })) : []
  }
  const cookie = { 'Content-Type': 'application/json', Cookie: 'eid_pay_test=1' }
  const start = async (over = {}) => {
    const res = await fetch(base + '/api/pay', { method: 'POST', headers: cookie, body: JSON.stringify({ first_name: 'سارة', last_name: 'محمد', phone: '55551234', amount: 250, ...over }) })
    const d = await res.json()
    assert.equal(res.status, 200, d.error)
    return { ref: d.ref, id: d.pay_url.split('/').pop() }
  }
  const status = async p => (await call('GET', `/api/pay/status?id=${p.id}`, undefined, null)).data
  const donate = async over => {
    const p = await start(over)
    skipcash.payments[p.id].statusId = 2
    return { ...p, ...await status(p) }
  }
  const receipt = ref => call('GET', `/api/pay/receipt?ref=${ref}`, undefined, null)
  const email = (ref, to) => call('POST', '/api/pay/receipt/email', { ref, email: to }, null)
  const year = new Date(Date.now() + 3 * 3600e3).getUTCFullYear()
  const no = n => `EID-${year}-${String(n).padStart(6, '0')}`

  // the two payments of the previous test took 1 and 2; unpaid tries take no number
  config('live')
  let list = (await call('GET', '/api/admin/donations')).data.donations
  assert.deepEqual(list.map(d => d.receipt_no).filter(Boolean), [no(2), no(1)])
  const unpaid = await start()
  assert.equal((await status(unpaid)).receipt_no, null)
  assert.equal((await receipt(unpaid.ref)).status, 404)
  assert.equal((await receipt('EIDUNKNOWN')).status, 404)

  // paid with an e-mail: next number and one message, however often SkipCash's answer is applied
  assert.equal((await call('PUT', '/api/admin/receipt-settings', { from_email: 'bad' })).status, 400)
  assert.equal((await call('PUT', '/api/admin/receipt-settings', { signer: { ar: 'المدير المالي' } }, null)).status, 401)
  assert.equal((await call('PUT', '/api/admin/receipt-settings', { signer: { ar: 'المدير المالي' }, copy_email: 'office@example.org', x: 1 })).status, 200)
  const a = await donate({ email: 'sara@example.com' })
  assert.deepEqual([a.receipt_no, a.receipt_mailed], [no(3), true])
  await status(a)
  assert.equal(mails().length, 2, 'the donor and the copy')
  assert.match(mails()[0].raw, /^To: sara@example\.com/m)
  assert.match(mails()[1].raw, /^To: office@example\.org/m)
  assert.match(mails()[0].raw, /^X-Args: .*-fnoreply@127\.0\.0\.1$/m, 'the envelope sender is the From address')
  assert.match(mails()[0].raw, /^Message-ID: <\w+@127\.0\.0\.1>/m)
  for (const s of [no(3), 'سارة محمد', '250.00 QAR', 'مائتان وخمسون ريالًا قطريًا', `/pay/receipt?ref=${a.ref}`]) assert.ok(mails()[0].text.includes(s), s)
  const r = (await receipt(a.ref)).data.receipt
  assert.deepEqual([r.no, r.name, r.amount, r.signer.ar], [no(3), 'سارة محمد', 250, 'المدير المالي'])
  assert.ok(!/5555|sara@/.test(JSON.stringify(r)), 'no phone or e-mail on the receipt')

  // several payments in a row: different numbers, without gaps
  const many = await Promise.all([1, 2, 3, 4].map(() => donate()))
  assert.deepEqual(many.map(d => d.receipt_no).sort(), [4, 5, 6, 7].map(no))

  // no e-mail given: the donor can ask for it, a limited number of times; a refused message is reported
  const b = many[0]
  assert.equal(b.receipt_mailed, false)
  assert.equal((await email(b.ref, 'nope')).status, 400)
  assert.equal((await email(unpaid.ref, 'x@example.com')).status, 404)
  fs.writeFileSync(path.join(tmp, 'mail-down'), '')
  assert.equal((await email(b.ref, 'x@example.com')).status, 502)
  fs.rmSync(path.join(tmp, 'mail-down'))
  assert.equal((await status(b)).receipt_mailed, false)
  for (let i = 0; i < 4; i++) assert.equal((await email(b.ref, 'x@example.com')).status, 200)
  assert.equal((await email(b.ref, 'x@example.com')).status, 429)
  const row = (await call('GET', '/api/admin/donations')).data.donations.find(d => d.ref === b.ref)
  assert.equal(row.email, 'x@example.com')
  assert.equal((await call('POST', `/api/admin/donations/${row.id}/receipt`, {})).status, 200, 'the admin can always resend')
  assert.equal((await call('POST', `/api/admin/donations/${row.id}/receipt`, {}, null)).status, 401)

  // with a mailbox set up, messages go through it; a refusal is shown to the admin, and donors still get theirs by mail()
  const seen = []
  let accept = true
  const smtp = net.createServer(s => {
    let data = null
    s.write('220 hi\r\n')
    readline.createInterface({ input: s, crlfDelay: Infinity }).on('line', l => {
      if (data) { if (l !== '.') return data.push(l); seen.push(data.join('\n')); data = null; return s.write('250 ok\r\n') }
      seen.push(l)
      if (l === 'DATA') { data = []; return s.write('354 go\r\n') }
      const plain = Buffer.from(l, 'base64').toString()
      s.write(l.startsWith('EHLO') ? '250-hi\r\n250 AUTH LOGIN\r\n' : l === 'AUTH LOGIN' || plain === 'donate@example.org' ? '334 x\r\n' : plain === 'pa ss' ? (accept ? '235 ok\r\n' : '535 wrong password\r\n') : '250 ok\r\n')
    })
    s.on('error', () => {})
  })
  await new Promise(done => smtp.listen(0, '127.0.0.1', done))
  fs.writeFileSync(path.join(tmp, 'smtp.php'), `<?php return ['host' => '127.0.0.1', 'port' => ${smtp.address().port}, 'user' => 'donate@example.org', 'password' => 'pa ss'];`)
  const before = mails().length
  assert.equal((await call('POST', `/api/admin/donations/${row.id}/receipt`, {})).status, 200)
  assert.equal(mails().length, before)
  assert.ok(seen.includes('MAIL FROM:<donate@example.org>') && seen.includes('RCPT TO:<x@example.com>'))
  assert.match(seen.find(l => l.includes('Subject:')), /^From: .* <donate@example\.org>$/m)
  const admin = (await call('GET', '/api/admin/donations')).data
  assert.deepEqual(admin.mailbox, { state: 'ready', user: 'donate@example.org' }, 'never the password')
  accept = false
  const r2 = await call('POST', `/api/admin/donations/${row.id}/receipt`, {})
  assert.equal(r2.status, 502)
  assert.match(r2.data.error, /535 wrong password/)
  assert.equal((await donate({ email: 'y@example.com' })).receipt_mailed, true)
  assert.equal(mails().length, before + 2, 'the donor and the office copy')
  smtp.close()
  fs.rmSync(path.join(tmp, 'smtp.php'))

  // sandbox payments have their own series and leave the real one alone
  config('sandbox')
  const t = await donate({ email: 't@example.com', lang: 'en' })
  assert.equal(t.receipt_no, 'TEST-000001')
  assert.match(mails().at(-1).raw, /^To: t@example\.com/m, 'no office copy of a test')
  assert.match(mails().at(-1).text, /no real money was paid/)
  config('live')
  assert.equal((await donate()).receipt_no, no(9))
  fs.rmSync(file)
})

test('SkipCash details for the Excel file', async () => {
  const file = path.join(tmp, 'skipcash.php')
  const config = mode => fs.writeFileSync(file, `<?php\nreturn ['mode' => '${mode}', 'client_id' => 'client-1', 'key_id' => 'key-1', 'key_secret' => 'secret-1', 'webhook_key' => 'hook-1'];\n`)
  const fill = async body => (await call('POST', '/api/admin/donations/fill', body)).data
  const row = async ref => (await call('GET', `/api/admin/donations/list?q=${ref}`)).data.donations[0]
  const start = async () => {
    const r = await call('POST', '/api/pay', { first_name: 'منى', last_name: 'علي', phone: '55551234', amount: 30 }, null)
    assert.equal(r.status, 200)
    return { ref: r.data.ref, id: r.data.pay_url.split('/').pop() }
  }
  const hook = (p, StatusId) => {
    const b = { PaymentId: p.id, Amount: '30.00', StatusId, TransactionId: p.ref, VisaId: 'SC1', CardType: 'Apple Pay' }
    const sig = crypto.createHmac('sha256', 'hook-1').update(['PaymentId', 'Amount', 'StatusId', 'TransactionId', 'VisaId'].map(k => `${k}=${b[k]}`).join(',')).digest('base64')
    return fetch(base + '/api/pay/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: sig }, body: JSON.stringify(b) })
  }
  assert.equal((await call('POST', '/api/admin/donations/fill', {}, null)).status, 401)
  assert.deepEqual((await fill({})).left, 0, 'nothing to ask while the gateway is off')
  config('live')
  const p = await start()
  await hook(p, 2) // the webhook has no network, finish time or reason
  let d = await row(p.ref)
  assert.deepEqual([d.card_type, d.visa_id, d.scheme, d.reason, d.finished_at], ['Apple Pay', 'SC1', '', '', d.paid_at])

  // SkipCash's answer may come without a time zone, in Qatar time; what identifies the donor or the card is not kept
  const qatar = new Date(Date.now() + 3 * 3600e3 + 60e3).toISOString().slice(0, 19)
  Object.assign(skipcash.payments[p.id], { statusId: 2, scheme: 'VISA', ReasonCode: '00', reasonDescription: 'Approved', finishedDate: qatar, cardNubmer: '411111', firstName: 'منى' })
  const failed = await start()
  Object.assign(skipcash.payments[failed.id], { statusId: 4, cardType: 'Debit Card', visaId: 'SC2', reasonCode: '05 - Do not honor', finishedDate: new Date().toISOString() })
  await hook(failed, 4)
  await fill({ test: true })
  assert.equal((await row(p.ref)).scheme, '', 'the live gateway is not asked about test payments')
  let r = await fill({})
  assert.equal(typeof r.left, 'number')
  d = await row(p.ref)
  assert.deepEqual([d.scheme, d.reason, d.status], ['VISA', '00 - Approved', 'paid'])
  assert.equal(d.finished_at.slice(0, 16), new Date(Date.parse(qatar + 'Z') - 3 * 3600e3).toISOString().slice(0, 16))
  d = await row(failed.ref)
  assert.deepEqual([d.card_type, d.visa_id, d.reason, d.status], ['Debit Card', 'SC2', '05 - Do not honor', 'failed'])
  const raw = spawnSync('php', ['-r', "echo (new PDO('sqlite:' . $argv[1]))->query(\"SELECT GROUP_CONCAT(gateway) FROM donations\")->fetchColumn();", path.join(tmp, 'db.sqlite')]).stdout.toString()
  assert.ok(raw.includes('VISA') && !/411111|منى|payUrl/.test(raw))

  // a later success replaces what was kept about the failed try
  await hook(failed, 2)
  d = await row(failed.ref)
  assert.deepEqual([d.status, d.card_type, d.reason], ['paid', 'Apple Pay', ''])
  // SkipCash down: it stops after three failures and nothing is lost
  await fill({ before: r.before })
  for (let i = 0; i < 3; i++) await hook(await start(), 2)
  skipcash.down = true
  r = await fill({})
  assert.deepEqual([r.failed, r.stopped], [3, true])
  skipcash.down = false
  // the browser's loop ends
  let before = 0
  for (let i = 0; ; i++) { r = await fill({ before }); before = r.before; if (!r.left) break; assert.ok(i < 20) }
  assert.equal(r.stopped, false)
  fs.rmSync(file)
})

test('donation reports', async () => {
  // old dates keep these rows apart from the payments of the previous tests
  const [a, b] = (await call('GET', '/api/donations', undefined, null)).data.donations[0].items
  const general = { id: 'general', name: 'تبرع عام - زكاة' }
  const rows = [
    // [status, is_test, amount, phone, created_at, paid_at, card, items, gift]
    ['paid', 0, 100, '+97400000001', '2020-03-09T20:59:00+00:00', '2020-03-09T21:00:00+00:00', 'Visa', [{ id: String(a.id), name: 'أ', amount: '60.00' }, { ...general, amount: '40.00' }], null], // 10 March, 00:00 in Qatar
    ['paid', 0, 50.25, '+97400000001', '2020-03-10T10:00:00+00:00', '2020-03-10T20:59:59+00:00', 'Visa', [{ id: String(a.id), name: 'أ', amount: '25.25' }, { id: String(a.id), name: 'أ', amount: '25.00' }], null], // 10 March, 23:59 in Qatar
    ['paid', 0, 1000, '+97400000002', '2020-03-10T21:00:00+00:00', '2020-03-10T21:00:00+00:00', 'Mastercard', [{ id: String(b.id), name: 'ب', amount: '1000.00' }], { to: 'سارة' }], // 11 March
    ['paid', 0, 70, '+97400000003', '2020-03-08T10:00:00+00:00', '2020-03-08T10:00:00+00:00', '', [{ id: '999999', name: '100% محذوف', amount: '70.00' }], null], // the period before
    ['failed', 0, 500, '+97400000004', '2020-03-10T10:00:00+00:00', null, '', [{ ...general, amount: '500.00' }], null],
    ['refunded', 0, 20, '+97400000004', '2020-03-10T10:00:00+00:00', '2020-03-10T10:00:00+00:00', 'Visa', [{ ...general, amount: '20.00' }], null],
    ['paid', 1, 9000, '+97400000005', '2020-03-10T10:00:00+00:00', '2020-03-10T10:00:00+00:00', 'Visa', [{ ...general, amount: '9000.00' }], null],
  ].map((r, i) => [`EIDREPORT${i}`, ...r.slice(0, 3), `متبرع ${i}`, ...r.slice(3, 7), JSON.stringify({ items: r[7], gift: r[8], lang: 'ar' }), r[0] === 'pending' || r[0] === 'failed' ? null : `OLD-${i}`])
  const code = `$db = new PDO('sqlite:' . $argv[1]); $st = $db->prepare('INSERT INTO donations (ref, status, is_test, amount, name, phone, created_at, paid_at, card_type, content, receipt_no) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    foreach (json_decode($argv[2], true) as $r) $st->execute($r);`
  const res = spawnSync('php', ['-r', code, path.join(tmp, 'db.sqlite'), JSON.stringify(rows)])
  assert.equal(res.status, 0, String(res.stderr) + String(res.stdout))
  const report = async qs => (await call('GET', `/api/admin/donations/report?${qs}`)).data
  const list = async qs => (await call('GET', `/api/admin/donations/list?${qs}`)).data
  const period = 'from=2020-03-10&to=2020-03-11'
  const flat = l => l.filter(x => x.count).map(x => [x.key, x.count, x.amount])

  for (const p of ['report', 'list', 'projects']) assert.equal((await call('GET', `/api/admin/donations/${p}`, undefined, null)).status, 401)
  assert.equal((await call('GET', '/api/admin/donations/report?from=2020-02-31')).status, 400)
  assert.equal((await call('GET', '/api/admin/donations/report?from=2020-03-12&to=2020-03-10')).status, 400)

  // days are Qatar days; refunded, failed and test payments are not money collected
  let r = await report(period)
  assert.deepEqual([r.amount, r.count, r.max, r.donors, r.repeat_donors], [1150.25, 3, 1000, 2, 1])
  assert.deepEqual(flat(r.series), [['2020-03-10', 2, 150.25], ['2020-03-11', 1, 1000]])
  assert.deepEqual(r.prev, { from: '2020-03-08', to: '2020-03-09', count: 1, amount: 70, donors: 1 })
  assert.deepEqual(r.statuses, { failed: { count: 1, amount: 500 }, paid: { count: 3, amount: 1150.25 }, refunded: { count: 1, amount: 20 } })
  assert.deepEqual(flat(r.projects), [[String(b.id), 1, 1000], [String(a.id), 2, 110.25], ['general', 1, 40]], 'two lines of one project are one donation')
  assert.deepEqual(flat(r.types), [['gift', 1, 1000], ['project', 2, 110.25], ['general', 1, 40]])
  assert.deepEqual(flat(r.cards), [['Mastercard', 1, 1000], ['Visa', 2, 150.25]])
  assert.deepEqual(flat(r.hours), [['0', 2, 1100], ['23', 1, 50.25]])
  assert.deepEqual(flat(r.weekdays), [['2', 2, 150.25], ['3', 1, 1000]])
  assert.deepEqual(flat(r.sizes), [['50', 1, 50.25], ['100', 1, 100], ['1000', 1, 1000]])
  assert.deepEqual(r.top_donors.map(d => [d.phone, d.name, d.amount]), [['+97400000002', 'متبرع 2', 1000], ['+97400000001', 'متبرع 1', 150.25]])
  assert.equal((await report(`${period}&test=1`)).amount, 9000)
  r = await report('')
  assert.deepEqual([r.from, r.by, r.prev, r.series[0].key], ['2020-03-08', 'month', null, '2020-03'])
  assert.equal(r.series.reduce((n, x) => n + x.count, 0), r.count, 'every payment is in the chart')

  // the payments table: filters, and cards that ignore the chosen status
  r = await list(`${period}&status=paid`)
  assert.deepEqual([r.total, r.donations.map(d => d.ref), r.statuses.failed.count], [3, ['EIDREPORT2', 'EIDREPORT1', 'EIDREPORT0'], 1])
  const refs = async qs => (await list(qs)).donations.map(d => d.ref)
  assert.deepEqual(await refs(`${period}&status=unsuccessful`), ['EIDREPORT4'])
  assert.deepEqual(await refs(`${period}&project=gift`), ['EIDREPORT2'])
  assert.deepEqual(await refs(`${period}&project=${a.id}`), ['EIDREPORT1', 'EIDREPORT0'])
  assert.deepEqual(await refs('q=٩٧٤٠٠٠٠٠٠٠٣'), ['EIDREPORT3'], 'Arabic digits work')
  assert.deepEqual(await refs(`q=${encodeURIComponent('100%')}`), ['EIDREPORT3'], '% is a plain character')
  assert.deepEqual(await refs('q=EIDREPORT_'), [])
  assert.deepEqual(await refs('q=old-2'), ['EIDREPORT2'])
  r = await list('page=999')
  assert.equal(r.page, r.pages)

  // projects: the period's payments, and money for projects deleted since
  const projects = async qs => (await call('GET', `/api/admin/donations/projects?${qs}`)).data.projects
  let p = await projects(period)
  assert.deepEqual([a, b].map(x => { const y = p.find(z => z.id === String(x.id)); return [y.online, y.count, y.state] }), [[110.25, 2, 'active'], [1000, 1, 'active']])
  assert.equal(p.find(x => x.id === 'general').online, 40)
  assert.ok(!p.some(x => x.state === 'deleted'))
  p = await projects('to=2020-03-09')
  assert.deepEqual(p.filter(x => x.online).map(x => [x.id, x.name, x.online, x.state]), [['999999', '100% محذوف', 70, 'deleted']])
})

test('settings, upload, accounts, password', async () => {
  const s = (await call('GET', '/api/admin/settings')).data
  s.phone = '+974 1111 2222'
  await call('PUT', '/api/admin/settings', s)
  assert.equal((await call('GET', '/api/site')).data.settings.phone, '+974 1111 2222')

  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  let r = await call('POST', '/api/admin/upload', { filename: 'My Photo.png', data: png })
  assert.equal(r.status, 200)
  const img = await fetch(base + r.data.url)
  assert.equal(img.status, 200)
  assert.equal(img.headers.get('content-type'), 'image/png')
  r = await call('POST', '/api/admin/upload', { filename: 'x.svg', data: 'data:image/svg+xml;base64,PHN2Zz4=' })
  assert.equal(r.status, 400)
  const seed = await fetch(base + '/api/seed.json')
  assert.equal(seed.status, 404, 'private API files are not downloadable')

  r = await call('POST', '/api/admin/admins', { username: 'editor', password: 'editor-pass-1' })
  assert.equal(r.status, 200)
  assert.equal((await call('GET', '/api/admin/admins')).data.length, 2)
  assert.equal((await call('DELETE', `/api/admin/admins/${r.data.id}`)).status, 200)

  r = await call('PUT', '/api/admin/password', { current: 'wrong', password: 'new-secret-9' })
  assert.equal(r.status, 400)
  r = await call('PUT', '/api/admin/password', { current: 'secret-pass-1', password: 'new-secret-9' })
  assert.equal(r.status, 200)
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'new-secret-9' }, null)).status, 200)
})

test('roles: a manager adds editors who edit only the content of their menu items', async () => {
  const menu = (await call('GET', '/api/admin/access-menu')).data
  const link = menu.find(m => m.parent_id !== null && /^\/page\//.test(m.url) && m.target)
  assert.ok(link, 'a menu link opens a sub-page')
  const group = menu.find(m => m.id === link.parent_id)
  const pagesUnder = menu.filter(m => m.parent_id === group.id && /^\/page\//.test(m.url)).map(m => m.url.slice(6))
  const home = (await call('GET', '/api/admin/sections')).data
  const anchored = home.find(s => s.content.anchor)
  const anchorItem = menu.find(m => m.url === `#${anchored.content.anchor}`)

  let r = await call('POST', '/api/admin/admins', { username: 'writer', password: 'writer-pass-1', role: 'editor', menu: [group.id, ...(anchorItem ? [anchorItem.id] : []), 999999] })
  assert.equal(r.status, 200)
  assert.equal(r.data.role, 'editor')
  assert.ok(!r.data.menu.includes(999999), 'unknown menu items are dropped')
  const editorId = r.data.id

  r = await call('POST', '/api/auth/login', { username: 'writer', password: 'writer-pass-1' }, null)
  assert.equal(r.status, 200)
  const ed = r.data.token
  assert.equal(r.data.user.role, 'editor')
  const all = (await call('GET', '/api/admin/pages')).data
  const mine = all.filter(p => pagesUnder.includes(p.slug)).map(p => p.id).sort()
  assert.deepEqual([...r.data.user.scope.pages].sort(), mine, 'a group gives every page under it')

  for (const url of ['/api/admin/menu', '/api/admin/settings', '/api/admin/admins', '/api/admin/entries', '/api/admin/donations', '/api/admin/access-menu']) {
    assert.equal((await call('GET', url, undefined, ed)).status, 403, url)
  }
  assert.deepEqual((await call('GET', '/api/admin/pages', undefined, ed)).data.map(p => p.id).sort(), mine)

  const pageId = mine[0]
  const other = all.find(p => !mine.includes(p.id))
  const sec = (await call('GET', `/api/admin/sections?page=${pageId}`, undefined, ed)).data[0]
  assert.equal((await call('PUT', `/api/admin/sections/${sec.id}`, { name: 'edited by editor' }, ed)).status, 200)
  assert.equal((await call('GET', `/api/admin/sections?page=${other.id}`, undefined, ed)).status, 403)
  const otherSec = (await call('GET', `/api/admin/sections?page=${other.id}`)).data[0]
  assert.equal((await call('PUT', `/api/admin/sections/${otherSec.id}`, { name: 'x' }, ed)).status, 403)
  r = await call('POST', '/api/admin/sections', { type: 'text', name: 'new', page_id: pageId }, ed)
  assert.equal(r.status, 200)
  const it = await call('POST', `/api/admin/sections/${r.data.id}/items`, { content: {} }, ed)
  assert.equal(it.status, 200)
  assert.equal((await call('PUT', `/api/admin/items/${it.data.id}`, { is_visible: false }, ed)).status, 200)
  assert.equal((await call('DELETE', `/api/admin/sections/${r.data.id}`, undefined, ed)).status, 200)
  assert.equal((await call('POST', '/api/admin/sections', { type: 'text', name: 'home' }, ed)).status, 403, 'no new home-page sections')

  const page = all.find(p => p.id === pageId)
  assert.equal((await call('PUT', `/api/admin/pages/${pageId}`, { title_ar: page.title_ar, slug: page.slug }, ed)).status, 200)
  assert.equal((await call('PUT', `/api/admin/pages/${pageId}`, { slug: 'moved-away' }, ed)).status, 403, 'only a manager changes a page link')

  const homeMine = (await call('GET', '/api/admin/sections', undefined, ed)).data
  if (anchorItem) {
    assert.deepEqual(homeMine.map(s => s.id), [anchored.id], 'a "#anchor" menu link gives that home-page section only')
    assert.equal((await call('PUT', `/api/admin/sections/${anchored.id}`, { name: anchored.name }, ed)).status, 200)
    assert.equal((await call('DELETE', `/api/admin/sections/${anchored.id}`, undefined, ed)).status, 403)
  } else {
    assert.equal(homeMine.length, 0)
  }

  // the manager changes the editor's menu items, then disables the account
  r = await call('PUT', `/api/admin/admins/${editorId}`, { menu: [] })
  assert.deepEqual(r.data.menu, [])
  assert.equal((await call('GET', `/api/admin/pages/${pageId}`, undefined, ed)).status, 403)
  r = await call('PUT', `/api/admin/admins/${editorId}`, { is_active: false })
  assert.equal(r.data.is_active, false)
  assert.equal((await call('GET', '/api/admin/pages', undefined, ed)).status, 401, 'a disabled account is logged out')
  assert.equal((await call('POST', '/api/auth/login', { username: 'writer', password: 'writer-pass-1' }, null)).status, 403)
  r = await call('PUT', `/api/admin/admins/${editorId}`, { is_active: true, password: 'reset-pass-22' })
  assert.equal((await call('POST', '/api/auth/login', { username: 'writer', password: 'reset-pass-22' }, null)).status, 200)

  const me = (await call('GET', '/api/auth/status')).data.user
  assert.equal(me.role, 'manager', 'the first account is the manager')
  assert.equal((await call('PUT', `/api/admin/admins/${me.id}`, { role: 'editor' })).status, 400)
  assert.equal((await call('PUT', `/api/admin/admins/${me.id}`, { is_active: false })).status, 400)
  assert.equal((await call('DELETE', `/api/admin/admins/${editorId}`)).status, 200)
})

test('donor accounts', async () => {
  const file = path.join(tmp, 'skipcash.php')
  const config = mode => fs.writeFileSync(file, `<?php\nreturn ['mode' => '${mode}', 'client_id' => 'client-1', 'key_id' => 'key-1', 'key_secret' => 'secret-1', 'webhook_key' => 'hook-1'];\n`)
  config('live')
  const mailFile = path.join(tmp, 'mail.txt')
  fs.rmSync(mailFile, { force: true })
  const link = (kind, to) => {
    const raw = fs.readFileSync(mailFile, 'utf8').split('=====\n').filter(m => m.includes(`To: ${to}`)).at(-1) || ''
    const text = raw.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/).slice(1).map(p => Buffer.from(p.split('--eid-')[0], 'base64').toString()).join('\n')
    return (new RegExp(`/account#${kind}=([\\w.-]+)`).exec(text) || [])[1]
  }
  // a browser: keeps the cookies it is given
  const browser = () => {
    const jar = {}
    const go = async (method, url, body) => {
      const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body && JSON.stringify(body) })
      for (const c of res.headers.getSetCookie()) {
        assert.match(c, /HttpOnly/i)
        assert.match(c, /SameSite=Lax/i)
        const [, k, v] = /^([^=]+)=([^;]*)/.exec(c)
        if (v === '' || v === 'deleted') delete jar[k]; else jar[k] = decodeURIComponent(v)
      }
      return { status: res.status, data: await res.json().catch(() => null) }
    }
    go.jar = jar
    go.donate = async (over = {}) => {
      const r = await go('POST', '/api/pay', { first_name: 'هدى', last_name: 'سالم', phone: '55550001', amount: 10, ...over })
      assert.equal(r.status, 200, r.data.error)
      const id = r.data.pay_url.split('/').pop()
      skipcash.payments[id].statusId = 2
      return (await go('GET', `/api/pay/status?id=${id}`)).data
    }
    go.refs = async () => (await go('GET', '/api/account')).data.account.donations.map(d => d.ref)
    return go
  }
  const huda = { first_name: 'هدى', last_name: 'سالم', phone: '55550001', email: 'Huda@Example.com', password: 'huda-pass-1' }

  // guests still donate with no account, and nobody signed in sees nothing
  const a = browser()
  assert.deepEqual((await a('GET', '/api/account')).data.account, { donor: null, donations: [] })
  const old = await browser().donate({ email: 'huda@example.com', amount: 70 }) // another device, before the account
  const guest = await a.donate({ amount: 20 })
  assert.equal(guest.status, 'paid')
  assert.equal(guest.in_account, false)
  const neighbour = await a.donate({ amount: 5, phone: '55559999' }) // someone else on the same device

  // registering: checks, then this browser's own donation is there but the other two are not
  for (const bad of [{ password: 'short' }, { email: 'nope' }, { phone: '12' }, { first_name: ' ' }]) assert.equal((await a('POST', '/api/account/register', { ...huda, ...bad })).status, 400)
  let r = await a('POST', '/api/account/register', huda)
  assert.equal(r.status, 200, r.data.error)
  assert.deepEqual(r.data.donor, { first_name: 'هدى', last_name: 'سالم', phone: '+97455550001', email: 'huda@example.com', verified: false })
  assert.deepEqual(r.data.donations.map(d => d.ref), [guest.ref])
  assert.equal((await browser()('POST', '/api/account/register', huda)).status, 409)
  assert.ok(!JSON.stringify(r.data).includes('password'))

  // donating while signed in goes to the account, with its receipt
  const mine = await a.donate({ amount: 30 })
  assert.equal(mine.in_account, true)
  assert.equal((await a('GET', '/api/pay')).data.donor.email, 'huda@example.com')
  r = (await a('GET', '/api/account')).data.account.donations
  assert.deepEqual(r.map(d => [d.ref, d.amount, d.status, d.receipt_no]), [[mine.ref, 30, 'paid', mine.receipt_no], [guest.ref, 20, 'paid', guest.receipt_no]])

  // the e-mail's earlier donations need the link and the account's own sign-in
  const verify = link('verify', 'huda@example.com')
  assert.ok(verify)
  assert.equal((await browser()('POST', '/api/account/verify', { token: verify })).status, 401)
  const other = browser()
  await other('POST', '/api/account/register', { ...huda, email: 'other@example.com', phone: '55550002' })
  assert.equal((await other('POST', '/api/account/verify', { token: verify })).status, 400)
  assert.deepEqual(await other.refs(), [])
  assert.equal((await a('POST', '/api/account/verify', { token: verify + 'x' })).status, 400)
  r = await a('POST', '/api/account/verify', { token: verify })
  assert.equal(r.data.donor.verified, true)
  assert.deepEqual(r.data.donations.map(d => d.ref).sort(), [old.ref, guest.ref, mine.ref].sort())
  assert.ok(!(await a.refs()).includes(neighbour.ref))

  // donor and admin sign-ins are separate
  assert.equal((await call('GET', '/api/admin/donations', undefined, a.jar.eid_donor)).status, 401)
  const mixed = browser()
  mixed.jar.eid_donor = token
  assert.equal((await mixed('GET', '/api/account')).data.account.donor, null)
  mixed.jar.eid_donor = verify // nor does an e-mailed token open a session
  assert.equal((await mixed('GET', '/api/account')).data.account.donor, null)

  // changing the e-mail needs the password and a new confirmation
  const same = { ...huda, email: 'huda@example.com', password: '' }
  assert.equal((await a('PUT', '/api/account', { ...same, first_name: 'هدي' })).data.donor.first_name, 'هدي')
  assert.equal((await a('PUT', '/api/account', { ...same, email: 'new@example.com' })).status, 400)
  assert.equal((await a('PUT', '/api/account', { ...same, email: 'other@example.com', password: 'huda-pass-1' })).status, 409)
  r = await a('PUT', '/api/account', { ...same, email: 'new@example.com', password: 'huda-pass-1' })
  assert.deepEqual([r.data.donor.email, r.data.donor.verified], ['new@example.com', false])
  assert.equal((await a('POST', '/api/account/verify', { token: verify })).status, 400, 'the link of the old e-mail')

  // a new password signs the other devices out
  const phone = browser()
  assert.equal((await phone('POST', '/api/account/login', { email: 'NEW@example.com', password: 'huda-pass-1' })).status, 200)
  assert.equal((await a('PUT', '/api/account/password', { current: 'wrong', password: 'huda-pass-2' })).status, 400)
  assert.equal((await a('PUT', '/api/account/password', { current: 'huda-pass-1', password: 'huda-pass-2' })).status, 200)
  assert.equal((await phone('GET', '/api/account')).data.account.donor, null)
  assert.equal((await a.refs()).length, 3)

  // forgotten password: same answer for unknown e-mails, one use per link
  assert.equal((await phone('POST', '/api/account/forgot', { email: 'nobody@example.com' })).status, 200)
  assert.equal(link('reset', 'nobody@example.com'), undefined)
  assert.equal((await phone('POST', '/api/account/forgot', { email: 'new@example.com' })).status, 200)
  const reset = link('reset', 'new@example.com')
  assert.equal((await phone('POST', '/api/account/reset', { token: reset, password: 'short' })).status, 400)
  r = await phone('POST', '/api/account/reset', { token: reset, password: 'huda-pass-3' })
  assert.deepEqual([r.status, r.data.donor.verified, r.data.donations.length], [200, true, 3])
  assert.equal((await phone('POST', '/api/account/reset', { token: reset, password: 'huda-pass-4' })).status, 400)
  assert.equal((await a('GET', '/api/account')).data.account.donor, null)

  // signing out clears both cookies; sandbox donations never mix with real ones
  assert.equal((await phone('POST', '/api/account/logout', {})).status, 200)
  assert.deepEqual(phone.jar, {})
  assert.equal((await phone('PUT', '/api/account', same)).status, 401)
  config('sandbox')
  await phone('POST', '/api/account/login', { email: 'new@example.com', password: 'huda-pass-3' })
  assert.equal((await phone.refs()).length, 3, 'a visitor still sees the real ones')
  phone.jar.eid_pay_test = '1'
  assert.deepEqual(await phone.refs(), [])
  assert.equal((await phone.donate()).in_account, true)
  assert.equal((await phone.refs()).length, 1)

  // guessing passwords is stopped, without locking the admin's login
  const thief = browser()
  for (let i = 0; i < 10; i++) assert.equal((await thief('POST', '/api/account/login', { email: 'new@example.com', password: 'x' + i })).status, 401)
  assert.equal((await thief('POST', '/api/account/login', { email: 'new@example.com', password: 'huda-pass-3' })).status, 429)
  assert.equal((await call('POST', '/api/auth/login', { username: 'admin', password: 'new-secret-9' }, null)).status, 200)
  fs.rmSync(file)
})

test('cases («حالات تراحم»): entered by an editor with that permission only, shown in the place of the campaigns', async () => {
  const site = async () => (await call('GET', '/api/site', undefined, null)).data
  let s = await site()
  const at = s.sections.findIndex(x => x.type === 'cases')
  const sec = s.sections[at]
  assert.deepEqual([sec.items.length, s.sections[at + 1].type, s.sections[at + 1].content.until_cases], [0, 'campaigns', true], 'empty, right before the campaigns it replaces')
  assert.ok(!JSON.stringify(s.menu).includes('"#campaigns"'), 'links to the campaigns go to the donations page')
  const campaigns = s.sections[at + 1]

  // a manager gives an account the cases and nothing else
  let r = await call('POST', '/api/admin/admins', { username: 'cases', password: 'cases-pass-1', role: 'editor', menu: [], cases: true })
  assert.deepEqual([r.data.role, r.data.menu, r.data.cases], ['editor', [], true])
  const editorId = r.data.id
  r = await call('POST', '/api/auth/login', { username: 'cases', password: 'cases-pass-1' }, null)
  const ed = r.data.token
  assert.deepEqual(r.data.user.scope, { pages: [], sections: [], cases: true })
  const items = `/api/admin/sections/${sec.id}/items`
  const one = { name: { ar: 'رجل يحتاج إلى علاج', en: '' }, group: 'adult', target: 1000, raised: 100 }
  for (const bad of [{ name: { ar: ' ', en: 'x' } }, { target: '' }, { target: -5 }, { raised: 'abc' }]) assert.equal((await call('POST', items, { content: { ...one, ...bad } }, ed)).status, 400)
  const first = (await call('POST', items, { content: one }, ed)).data
  assert.equal(first.content.number, '1001', 'the next free number')
  const second = (await call('POST', items, { content: { ...one, number: '2665', group: 'other' }, is_visible: false }, ed)).data
  assert.deepEqual([second.content.number, second.content.group], ['2665', ''])
  assert.equal((await call('POST', items, { content: { ...one, number: '2665' } }, ed)).status, 409)
  assert.equal((await call('PUT', `/api/admin/items/${second.id}`, { content: { ...second.content, raised: 250 } }, ed)).data.content.number, '2665', 'keeps its own number')
  assert.equal((await call('POST', `${items}/reorder`, { ids: [second.id, first.id] }, ed)).status, 200)
  r = await call('GET', '/api/admin/cases', undefined, ed)
  assert.deepEqual(r.data.cases.map(x => [x.id, x.is_visible, x.online]), [[second.id, false, 0], [first.id, true, 0]])

  // nothing else is open to them
  for (const url of ['/api/admin/menu', '/api/admin/settings', '/api/admin/admins', '/api/admin/entries', '/api/admin/donations', '/api/admin/donations/report', `/api/admin/sections/${sec.id}`]) assert.equal((await call('GET', url, undefined, ed)).status, 403, url)
  assert.equal((await call('PUT', `/api/admin/sections/${sec.id}`, { is_visible: false }, ed)).status, 403)
  assert.equal((await call('POST', `/api/admin/sections/${campaigns.id}/items`, { content: {} }, ed)).status, 403)
  for (const m of ['PUT', 'DELETE']) assert.equal((await call(m, `/api/admin/items/${campaigns.items[0].id}`, {}, ed)).status, 403)

  // the site: the case takes the campaigns' place on the home page; the campaigns stay on /donate
  s = await site()
  assert.deepEqual(s.sections.find(x => x.type === 'cases').items.map(i => i.id), [first.id])
  assert.ok(!s.sections.some(x => x.id === campaigns.id))
  const groups = (await call('GET', '/api/donations', undefined, null)).data.donations
  assert.ok(groups.some(g => g.id === campaigns.id) && !groups.some(g => g.id === sec.id))
  r = await call('GET', '/api/cases', undefined, null)
  assert.deepEqual(r.data.cases.items.map(i => i.id), [first.id], 'hidden cases stay hidden')
  r = await call('GET', `/api/donate/${first.id}`, undefined, null)
  assert.deepEqual([r.status, r.data.section.type], [200, 'cases'])
  assert.equal((await call('GET', `/api/donate/${second.id}`, undefined, null)).status, 404)

  // paying for a case, and what the case's page in /admin shows for it
  const file = path.join(tmp, 'skipcash.php')
  fs.writeFileSync(file, "<?php\nreturn ['mode' => 'live', 'client_id' => 'client-1', 'key_id' => 'key-1', 'key_secret' => 'secret-1', 'webhook_key' => 'hook-1'];\n")
  r = await call('POST', '/api/pay', { first_name: 'هدى', last_name: 'سالم', phone: '55550001', amount: 40, items: [{ id: String(first.id), amount: 40 }] }, null)
  assert.equal(r.status, 200, r.data.error)
  const id = r.data.pay_url.split('/').pop()
  skipcash.payments[id].statusId = 2
  assert.equal((await call('GET', `/api/pay/status?id=${id}`, undefined, null)).data.status, 'paid')
  fs.rmSync(file)
  assert.equal((await call('GET', '/api/admin/cases', undefined, ed)).data.cases.find(x => x.id === first.id).online, 40)
  const project = (await call('GET', '/api/admin/donations/projects')).data.projects.find(p => p.id === String(first.id))
  assert.deepEqual([project.name, project.online, project.state], [one.name.ar, 40, 'active'])

  // one cases section only; taking the permission away closes the page at once
  assert.equal((await call('POST', '/api/admin/sections', { type: 'cases' })).status, 409)
  assert.equal((await call('POST', `/api/admin/sections/${sec.id}/duplicate`)).status, 409)
  assert.equal((await call('PUT', `/api/admin/admins/${editorId}`, { menu: [] })).data.cases, true, 'other changes keep it')
  assert.equal((await call('PUT', `/api/admin/admins/${editorId}`, { cases: false })).data.cases, false)
  assert.equal((await call('GET', '/api/admin/cases', undefined, ed)).status, 403)
  assert.equal((await call('DELETE', `/api/admin/items/${first.id}`, undefined, ed)).status, 403)

  // with no visible case the campaigns are back
  for (const x of [first, second]) assert.equal((await call('DELETE', `/api/admin/items/${x.id}`)).status, 200)
  assert.ok((await site()).sections.some(x => x.id === campaigns.id))
})
