// Section type registry: drives both the admin forms and the defaults for newly added sections.
// Field types: text, textarea, image, file (PDF), number, url, select, color, bool, list (repeatable sub-fields)
import { ICON_OPTIONS, SOCIAL_OPTIONS } from './icons.jsx'

const bi = (key, label, type = 'text', extra = {}) => ({ key, label, type, bi: true, ...extra })
const f = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra })
const b = (ar, en) => ({ ar, en })

const LIGHT_BG = [['white', 'أبيض'], ['cream', 'كريمي فاتح'], ['warm', 'رمادي دافئ']]
const ALL_BG = [...LIGHT_BG, ['navy', 'كحلي'], ['maroon', 'عنابي']]

const anchor = f('anchor', 'المعرّف (للربط من المنيو)', 'text', { help: 'مثال: impact ← واربطه في المنيو بـ #impact', dir: 'ltr' })
const bgLight = f('bg', 'لون الخلفية', 'select', { options: LIGHT_BG })
const heading = [bi('eyebrow', 'العنوان الصغير'), bi('title', 'العنوان'), bi('subtitle', 'الوصف', 'textarea')]
const FORM_KINDS = [['text', 'نص قصير'], ['email', 'بريد إلكتروني'], ['tel', 'رقم جوال'], ['number', 'رقم'], ['date', 'تاريخ'],
  ['select', 'قائمة منسدلة (اختيار واحد)'], ['checkboxes', 'اختيار متعدد'], ['textarea', 'نص طويل']]
// Who a case («حالات تراحم») is for; also the filters on the site.
export const GROUPS = [['adult', 'بالغين'], ['child', 'أطفال'], ['family', 'أسر']]
const button = (key = 'button', label = 'نص الزر') => [bi(key, label), f(`${key}_url`, 'رابط الزر', 'url')]

export const SECTION_TYPES = {
  hero: {
    label: 'الواجهة الرئيسية (Hero)',
    description: 'صور متغيرة مع عنوان كبير وبطاقة تبرع سريع',
    fields: [
      anchor, bi('eyebrow', 'العنوان الصغير'), bi('title', 'العنوان'), bi('title_gold', 'العنوان (الجزء الذهبي)'),
      bi('subtitle', 'الوصف', 'textarea'), ...button('btn_primary', 'الزر الرئيسي'), ...button('btn_secondary', 'الزر الثانوي'),
      f('slide_seconds', 'مدة الشريحة (بالثواني)', 'number'),
      f('show_donation_card', 'إظهار بطاقة التبرع', 'bool'),
      bi('donate_title', 'عنوان بطاقة التبرع'), bi('once_label', 'نص «مرة واحدة»'), bi('monthly_label', 'نص «شهري»'),
      bi('category_placeholder', 'نص اختيار باب الخير'),
      bi('categories', 'أبواب الخير (كل باب في سطر)', 'textarea'),
      f('amounts', 'المبالغ المقترحة (مفصولة بفاصلة)', 'text', { dir: 'ltr' }),
      f('default_amount', 'المبلغ المختار افتراضيًا', 'number'), f('currency', 'العملة', 'text', { dir: 'ltr' }),
      bi('other_amount', 'نص «مبلغ آخر»'), bi('donate_button', 'نص زر التبرع'),
      f('donate_action_url', 'رابط صفحة الدفع', 'url', { help: 'يُضاف له تلقائيًا: amount و type و category. اتركه فارغًا لاستخدام بوابة SkipCash بعد تفعيلها.' }),
      bi('secure_note', 'ملاحظة الدفع الآمن'),
    ],
    item: { label: 'شريحة', title: c => c.label, fields: [f('image', 'الصورة', 'image'), bi('label', 'اسم الشريحة'), f('position', 'موضع الصورة', 'text', { help: 'مثال: 50% 30%', dir: 'ltr' })] },
    defaults: () => ({ content: { anchor: '', eyebrow: b('', ''), title: b('عنوان جديد', 'New title'), title_gold: b('', ''), subtitle: b('', ''),
      btn_primary: b('تبرع الآن', 'Donate Now'), btn_primary_url: '#donate', btn_secondary: b('', ''), btn_secondary_url: '', slide_seconds: 8,
      show_donation_card: false, amounts: '100, 300, 500, 1000', default_amount: 300, currency: 'QAR' }, items: [] }),
  },

  gates: {
    label: 'أبواب الخير (أيقونات)',
    description: 'شبكة أيقونات لمجالات التبرع',
    fields: [anchor, bgLight, ...heading, ...button()],
    item: { label: 'باب', title: c => c.name, fields: [bi('name', 'الاسم'), f('icon', 'الأيقونة', 'select', { options: ICON_OPTIONS }), f('icon_image', 'أو صورة أيقونة مخصصة', 'image'), f('url', 'الرابط', 'url')] },
    defaults: () => ({ content: { anchor: '', bg: 'white', eyebrow: b('', ''), title: b('عنوان القسم', 'Section title'), subtitle: b('', '') }, items: [] }),
  },

  campaigns: {
    label: 'الحملات (مع نسبة الإنجاز)',
    description: 'بطاقات حملات فيها المبلغ المجموع والهدف',
    fields: [anchor, bgLight, ...heading, ...button(),
      bi('pct_label', 'نص «مكتمل»'), bi('target_label', 'نص «الهدف»'), bi('raised_label', 'نص «جُمع»'),
      bi('beneficiaries_label', 'نص «المستفيدون»'), bi('cta', 'نص زر البطاقة'), f('currency', 'العملة', 'text', { dir: 'ltr' }),
      f('amounts', 'المبالغ المقترحة في صفحة التبرع (مفصولة بفاصلة)', 'text', { dir: 'ltr', help: 'مثال: 50, 100, 250, 500' }),
      f('donate_action_url', 'رابط صفحة الدفع', 'url', { help: 'يُضاف له تلقائيًا: amount و type و campaign. لو تركته فارغًا يُستخدم رابط قسم الواجهة الرئيسية، أو بوابة SkipCash بعد تفعيلها.' }),
      f('listing_only', 'إظهار الحملات في صفحة التبرعات فقط (مش في الصفحة)', 'bool', { help: 'كل الحملات بتظهر في صفحة التبرعات /donate. علّم هنا لو عايز القسم ده يختفي من الصفحة نفسها.' }),
      f('until_cases', 'يختفي من الصفحة لما تكون فيه حالات تراحم ظاهرة', 'bool', { help: 'الحملات نفسها بتفضل موجودة في صفحة التبرعات /donate.' })],
    item: { label: 'حملة', title: c => c.name, fields: [f('image', 'الصورة', 'image'), bi('name', 'اسم الحملة'), bi('location', 'المكان'),
      bi('category', 'التصنيف (مثال: كفالة الأيتام)'),
      bi('desc', 'الوصف المختصر', 'textarea'), bi('details', 'تفاصيل المشروع (تظهر في صفحة التبرع)', 'textarea'),
      f('gallery', 'صور إضافية لصفحة التبرع', 'list', { itemLabel: 'صورة', fields: [f('image', 'الصورة', 'image')] }),
      f('raised', 'المبلغ المجموع', 'number'), f('target', 'المبلغ المستهدف', 'number'), f('donors', 'عدد المتبرعين', 'number'),
      f('beneficiaries', 'عدد المستفيدين', 'number'), bi('duration', 'مدة التنفيذ (مثال: 4 شهور)'),
      f('share_price', 'قيمة السهم (اختياري)', 'number', { help: 'لو كتبت قيمة، المتبرع يختار عدد الأسهم بدل المبلغ.' }),
      bi('permit', 'رقم الترخيص'),
      f('url', 'رابط الحملة', 'url', { help: 'اتركه فارغًا عشان زر البطاقة يفتح صفحة تفاصيل التبرع الخاصة بالحملة.' })] },
    defaults: () => ({ content: { anchor: '', bg: 'warm', eyebrow: b('', ''), title: b('حملات', 'Campaigns'), subtitle: b('', ''),
      pct_label: b('مكتمل', 'Complete'), target_label: b('الهدف', 'Target'), raised_label: b('جُمع', 'Raised'),
      beneficiaries_label: b('المستفيدون', 'Beneficiaries'), cta: b('ساهم الآن', 'Contribute Now'), currency: 'QAR' }, items: [] }),
  },

  cases: {
    label: 'حالات تراحم',
    description: 'بطاقات حالات إنسانية ببحث وتصفية والمبلغ المطلوب لكل حالة',
    itemsPage: '#/cases', // the items have their own page in /admin, with its own permission
    fields: [anchor, bgLight, bi('title', 'العنوان'), bi('subtitle', 'الوصف', 'textarea'),
      f('home_count', 'عدد الحالات اللي تظهر في الصفحة الرئيسية', 'number', { help: 'الباقي بيظهر في صفحة كل الحالات /cases.' }), f('currency', 'العملة', 'text', { dir: 'ltr' }),
      f('amounts', 'المبالغ المقترحة في صفحة التبرع (مفصولة بفاصلة)', 'text', { dir: 'ltr', help: 'مثال: 50, 100, 250, 500' }),
      f('donate_action_url', 'رابط صفحة الدفع', 'url', { help: 'لو تركته فارغًا يُستخدم رابط قسم الواجهة الرئيسية، أو بوابة SkipCash بعد تفعيلها.' })],
    item: { label: 'حالة', title: c => c.name, fields: [
      bi('name', 'عنوان الحالة', 'text', { help: 'مثال: رجل عمره 52 سنة يحتاج إلى علاج. من غير اسم صاحب الحالة.' }),
      f('number', 'رقم الحالة', 'text', { dir: 'ltr', help: 'اتركه فارغًا عشان ياخد الرقم التالي لوحده.' }),
      f('group', 'الفئة', 'select', { options: GROUPS }),
      bi('category', 'نوع الحالة (مثال: علاج، إيجار، ديون)'), bi('location', 'المكان (اختياري)'),
      f('target', 'المبلغ المطلوب', 'number'), f('raised', 'المبلغ المجموع', 'number', { help: 'بتحدّثه إنت: الدفع أونلاين مش بيتجمع هنا لوحده.' }),
      f('image', 'الصورة', 'image', { help: 'لو تركتها فارغة تظهر رسمة توضيحية حسب نوع الحالة.' }),
      f('ai_image', 'الصورة مولّدة بالذكاء الاصطناعي (يظهر تنبيه عليها)', 'bool'),
      bi('details', 'تفاصيل الحالة (تظهر في صفحتها)', 'textarea')] },
    defaults: () => ({ content: { anchor: 'cases', bg: 'warm', title: b('حالات تراحم', 'Tarahum Cases'), subtitle: b('', ''), home_count: 6, currency: 'QAR', amounts: '50, 100, 250, 500' }, items: [] }),
  },

  centers: {
    label: 'بطاقات صور طويلة (المراكز)',
    description: 'بطاقات بصورة كاملة ونص فوقها',
    fields: [anchor, bgLight, ...heading, bi('button', 'نص زر البطاقة')],
    item: { label: 'بطاقة', title: c => c.name, fields: [f('image', 'الصورة', 'image'), bi('name', 'الاسم'), bi('desc', 'الوصف', 'textarea'),
      f('shade', 'لون التظليل', 'color'), f('url', 'الرابط', 'url')] },
    defaults: () => ({ content: { anchor: '', bg: 'white', eyebrow: b('', ''), title: b('عنوان القسم', 'Section title'), subtitle: b('', ''), button: b('اكتشف', 'Discover') }, items: [] }),
  },

  impact: {
    label: 'أرقام وإحصائيات',
    description: 'أرقام كبيرة على خلفية كحلي',
    fields: [anchor, ...heading, bi('note', 'ملاحظة أسفل القسم')],
    item: { label: 'رقم', title: c => c.label, fields: [f('num', 'الرقم', 'text', { dir: 'ltr' }), bi('unit', 'الوحدة'), bi('label', 'العنوان'), bi('note', 'ملاحظة')] },
    defaults: () => ({ content: { anchor: '', eyebrow: b('', ''), title: b('في أرقام', 'In Numbers'), subtitle: b('', ''), note: b('', '') }, items: [] }),
  },

  story: {
    label: 'قصة (صورة + اقتباس)',
    description: 'صورة كبيرة بجانب قصة واقتباس',
    fields: [anchor, bgLight, f('image', 'الصورة', 'image'), bi('badge', 'الشارة'), bi('location', 'المكان والتاريخ'),
      bi('title', 'العنوان (يمكن استخدام أكثر من سطر)', 'textarea'), bi('quote', 'الاقتباس', 'textarea'), bi('attribution', 'صاحب الاقتباس'), ...button()],
    item: null,
    defaults: () => ({ content: { anchor: '', bg: 'cream', image: '', badge: b('قصة أثر', 'Impact Story'), title: b('عنوان القصة', 'Story title'), quote: b('', '') }, items: [] }),
  },

  projects: {
    label: 'مشاريع (بتبويبين)',
    description: 'بطاقات مشاريع مقسمة على تبويبين',
    fields: [anchor, bgLight, bi('eyebrow', 'العنوان الصغير'), bi('title', 'العنوان'), bi('tab1', 'اسم التبويب الأول'), bi('tab2', 'اسم التبويب الثاني'), bi('view_label', 'نص رابط المشروع')],
    item: { label: 'مشروع', title: c => c.type, fields: [f('tab', 'التبويب', 'select', { options: [['tab1', 'التبويب الأول'], ['tab2', 'التبويب الثاني']] }),
      f('image', 'الصورة', 'image'), bi('type', 'نوع المشروع'), bi('location', 'المكان'), bi('desc', 'الوصف', 'textarea'), f('url', 'الرابط', 'url')] },
    defaults: () => ({ content: { anchor: '', bg: 'white', eyebrow: b('', ''), title: b('مشاريعنا', 'Our Projects'), tab1: b('داخل قطر', 'In Qatar'), tab2: b('حول العالم', 'Worldwide'), view_label: b('اطلع على المشروع', 'View Project') }, items: [] }),
  },

  governance: {
    label: 'بطاقات على خلفية كحلي (الحوكمة)',
    description: 'أيقونات وعناوين على خلفية داكنة',
    fields: [anchor, ...heading, ...button(), bi('view_label', 'نص رابط البطاقة')],
    item: { label: 'بطاقة', title: c => c.title, fields: [f('icon', 'الأيقونة', 'select', { options: ICON_OPTIONS }), f('icon_image', 'أو صورة أيقونة مخصصة', 'image'),
      bi('title', 'العنوان'), bi('desc', 'الوصف', 'textarea'), f('url', 'الرابط', 'url')] },
    defaults: () => ({ content: { anchor: '', eyebrow: b('', ''), title: b('عنوان القسم', 'Section title'), subtitle: b('', ''), view_label: b('اطلع الآن', 'View Now') }, items: [] }),
  },

  join: {
    label: 'بطاقات دعوة (انضم إلينا)',
    description: 'بطاقات ملونة بأيقونة وزر',
    fields: [anchor, bgLight, bi('eyebrow', 'العنوان الصغير'), bi('title', 'العنوان')],
    item: { label: 'بطاقة', title: c => c.title, fields: [f('icon', 'الأيقونة', 'select', { options: ICON_OPTIONS }), f('accent', 'اللون', 'color'),
      bi('title', 'العنوان'), bi('desc', 'الوصف', 'textarea'), bi('cta', 'نص الزر'), f('url', 'رابط الزر', 'url')] },
    defaults: () => ({ content: { anchor: '', bg: 'warm', eyebrow: b('', ''), title: b('عنوان القسم', 'Section title') }, items: [] }),
  },

  media: {
    label: 'الأخبار',
    description: 'خبر رئيسي كبير وأخبار جانبية',
    fields: [anchor, bgLight, bi('eyebrow', 'العنوان الصغير'), bi('title', 'العنوان'), ...button()],
    item: { label: 'خبر', title: c => c.title, fields: [f('image', 'الصورة', 'image'), bi('date', 'التاريخ'), bi('title', 'العنوان'), bi('desc', 'الملخص', 'textarea'), bi('body', 'نص الخبر كاملًا (يظهر في صفحة الخبر)', 'textarea'),
      f('url', 'رابط خارجي للخبر (اختياري: اتركه فارغًا لفتح صفحة الخبر)', 'url')] },
    defaults: () => ({ content: { anchor: '', bg: 'white', eyebrow: b('', ''), title: b('آخر الأخبار', 'Latest News') }, items: [] }),
  },

  partners: {
    label: 'الشركاء (شعارات)',
    description: 'شعارات الشركاء',
    fields: [anchor, bgLight, bi('eyebrow', 'العنوان الصغير'), bi('title', 'العنوان')],
    item: { label: 'شريك', title: c => c.name, fields: [bi('name', 'اسم الشريك'), f('logo', 'الشعار', 'image'), f('url', 'موقع الشريك', 'url')] },
    defaults: () => ({ content: { anchor: '', bg: 'warm', eyebrow: b('', ''), title: b('شركاء النجاح', 'Partners') }, items: [] }),
  },

  cards: {
    label: 'بطاقات عامة (صورة + نص)',
    description: 'قسم مرن: شبكة بطاقات بصورة وعنوان ووصف',
    fields: [anchor, bgLight, ...heading, f('columns', 'عدد الأعمدة', 'select', { options: [['2', '2'], ['3', '3'], ['4', '4']] }),
      f('open_details', 'كل بطاقة تفتح صفحة تفاصيل (مثل الأخبار)', 'bool'), ...button()],
    item: { label: 'بطاقة', title: c => c.title, fields: [f('image', 'الصورة', 'image'), bi('date', 'التاريخ (اختياري)'), bi('title', 'العنوان'), bi('desc', 'الوصف', 'textarea'),
      bi('body', 'النص الكامل (يظهر في صفحة التفاصيل)', 'textarea'), bi('link_label', 'نص الرابط'), f('url', 'الرابط', 'url')] },
    defaults: () => ({ content: { anchor: '', bg: 'white', eyebrow: b('', ''), title: b('عنوان القسم', 'Section title'), subtitle: b('', ''), columns: '3' }, items: [] }),
  },

  text_block: {
    label: 'نص وصورة',
    description: 'قسم حر: عنوان وفقرة وصورة اختيارية وزر',
    fields: [anchor, f('bg', 'لون الخلفية', 'select', { options: ALL_BG }), bi('eyebrow', 'العنوان الصغير'), bi('title', 'العنوان'),
      bi('body', 'النص', 'textarea'), f('image', 'الصورة (اختياري)', 'image'),
      f('image_side', 'مكان الصورة', 'select', { options: [['start', 'في البداية'], ['end', 'في النهاية']] }), ...button()],
    item: null,
    defaults: () => ({ content: { anchor: '', bg: 'white', eyebrow: b('', ''), title: b('عنوان جديد', 'New title'), body: b('اكتب النص هنا', 'Write your text here'), image: '', image_side: 'end' }, items: [] }),
  },

  documents: {
    label: 'ملفات ومستندات (PDF)',
    description: 'قائمة ملفات للتحميل مثل التقارير والسياسات',
    fields: [anchor, bgLight, ...heading, bi('link_label', 'نص زر التحميل')],
    item: { label: 'ملف', title: c => c.title, fields: [bi('title', 'العنوان'), bi('desc', 'وصف قصير', 'textarea'), f('file', 'الملف', 'file')] },
    defaults: () => ({ content: { anchor: '', bg: 'white', eyebrow: b('', ''), title: b('الملفات', 'Documents'), subtitle: b('', ''), link_label: b('تحميل PDF', 'Download PDF') }, items: [] }),
  },

  cta_banner: {
    label: 'شريط دعوة (زر كبير)',
    description: 'شريط ملون بعنوان وزر',
    fields: [anchor, f('bg', 'لون الخلفية', 'select', { options: [['maroon', 'عنابي'], ['navy', 'كحلي']] }), f('image', 'صورة خلفية (اختياري)', 'image'),
      bi('title', 'العنوان'), bi('subtitle', 'الوصف', 'textarea'), ...button()],
    item: null,
    defaults: () => ({ content: { anchor: '', bg: 'maroon', title: b('ساهم معنا اليوم', 'Give today'), subtitle: b('', ''), button: b('تبرع الآن', 'Donate Now'), button_url: '#donate' }, items: [] }),
  },

  form: {
    label: 'نموذج تسجيل (تطوع، شراكة، …)',
    description: 'نموذج يملؤه الزائر، وطلباته توصلك في «الطلبات الواردة»',
    fields: [anchor, bgLight, ...heading,
      bi('side_title', 'عنوان العمود الجانبي'), bi('side_points', 'مميزات تظهر بجانب النموذج (كل ميزة في سطر)', 'textarea'),
      f('image', 'صورة العمود الجانبي (اختياري)', 'image'),
      bi('submit', 'نص زر الإرسال'), bi('success', 'رسالة الشكر بعد الإرسال', 'textarea'), bi('privacy', 'ملاحظة الخصوصية تحت الزر'),
      f('notify_email', 'بريد يوصله إشعار بكل طلب جديد (اختياري)', 'text', { dir: 'ltr', help: 'الطلبات كلها بتتحفظ في «الطلبات الواردة» حتى لو سبته فاضي.' })],
    item: { label: 'خانة', title: c => c.label, fields: [bi('label', 'اسم الخانة'),
      f('kind', 'نوع الخانة', 'select', { options: FORM_KINDS }),
      bi('options', 'الاختيارات (كل اختيار في سطر)', 'textarea', { help: 'للقائمة المنسدلة والاختيار المتعدد بس.' }),
      bi('placeholder', 'نص إرشادي داخل الخانة (اختياري)'),
      f('required', 'خانة إجبارية', 'bool'), f('wide', 'بعرض النموذج كله', 'bool')] },
    defaults: () => ({ content: { anchor: '', bg: 'cream', eyebrow: b('', ''), title: b('سجّل معنا', 'Register with us'), subtitle: b('', ''),
      side_title: b('', ''), side_points: b('', ''), image: '', submit: b('إرسال الطلب', 'Send'),
      success: b('شكرًا لك! وصلنا طلبك وهنتواصل معاك قريبًا.', 'Thank you! We received your request and will contact you soon.'),
      privacy: b('بياناتك تُستخدم للتواصل معك فقط.', 'Your details are used only to contact you.'), notify_email: '' },
      items: [
        { label: b('الاسم الكامل', 'Full name'), kind: 'text', options: b('', ''), placeholder: b('', ''), required: true, wide: false },
        { label: b('رقم الجوال', 'Mobile number'), kind: 'tel', options: b('', ''), placeholder: b('', ''), required: true, wide: false },
        { label: b('البريد الإلكتروني', 'Email'), kind: 'email', options: b('', ''), placeholder: b('', ''), required: false, wide: true },
      ] }),
  },

  gift: {
    label: 'أغلى هدية (الإهداء)',
    description: 'دعوة للتبرع كهدية باسم من تحب، وتتحكم في صفحة الإهداء /gift',
    fields: [anchor, bgLight, ...heading, ...button(), f('image', 'صورة (اختياري)', 'image', { help: 'لو تركتها فارغة يظهر شكل بطاقة الإهداء.' }),
      bi('page_subtitle', 'وصف صفحة الإهداء', 'textarea'), bi('hadith', 'الحديث أو العبارة في صفحة الإهداء'),
      f('amounts', 'المبالغ المقترحة (مفصولة بفاصلة)', 'text', { dir: 'ltr' }), f('currency', 'العملة', 'text', { dir: 'ltr' }),
      f('donate_action_url', 'رابط صفحة الدفع', 'url', { help: 'يُضاف له تلقائيًا: amount و campaign و gift وبيانات الإهداء. لو تركته فارغًا يُستخدم رابط قسم الواجهة الرئيسية، أو بوابة SkipCash بعد تفعيلها.' })],
    item: { label: 'مناسبة', title: c => c.name, fields: [bi('name', 'اسم المناسبة'), f('icon', 'الأيقونة', 'select', { options: ICON_OPTIONS }),
      bi('message', 'نص الإهداء المقترح', 'textarea')] },
    defaults: () => ({ content: { anchor: 'gift', bg: 'cream', eyebrow: b('تهادوا تحابوا', 'Give gifts, grow in love'), title: b('أغلى هدية', 'The Most Precious Gift'),
      subtitle: b('', ''), button: b('أهدِ الآن', 'Send a gift'), button_url: '/gift', image: '', amounts: '50, 100, 250, 500', currency: 'QAR' },
      items: [{ icon: 'gift', name: b('إهداء لمن تحب', 'For someone I love'), message: b('أهديتك هذه الصدقة محبةً لك، جعلها الله في ميزان حسناتك.', 'I give this charity in your name out of love.') }] }),
  },
}

const linkList = (key, label) => f(key, label, 'list', { itemLabel: 'رابط', fields: [bi('label', 'النص'), f('url', 'الرابط', 'url')] })

export const SETTINGS_GROUPS = [
  { title: 'عام', fields: [bi('site_name', 'اسم الموقع'), f('logo', 'الشعار', 'image'), bi('donate_label', 'نص زر التبرع في الهيدر'), f('donate_url', 'رابط زر التبرع', 'url', { help: 'اكتب /donate عشان يفتح صفحة التبرعات.' })] },
  { title: 'صفحة التبرعات (/donate)', fields: [bi('donations_title', 'العنوان'), bi('donations_subtitle', 'الوصف', 'textarea'), f('donations_image', 'صورة الخلفية', 'image')] },
  { title: 'الشريط العلوي', fields: [f('topbar_visible', 'إظهار الشريط العلوي', 'bool'), linkList('topbar_links', 'روابط الشريط العلوي')] },
  { title: 'السوشيال ميديا', fields: [f('socials', 'الحسابات', 'list', { itemLabel: 'حساب', fields: [f('platform', 'المنصة', 'select', { options: SOCIAL_OPTIONS }), f('url', 'الرابط', 'url')] })] },
  { title: 'الفوتر', fields: [bi('footer_desc', 'وصف المؤسسة', 'textarea'),
    f('footer_columns', 'أعمدة الروابط', 'list', { itemLabel: 'عمود', fields: [bi('title', 'عنوان العمود'), linkList('links', 'الروابط')] }),
    f('newsletter_visible', 'إظهار النشرة البريدية', 'bool'), bi('newsletter_title', 'عنوان النشرة'), bi('newsletter_placeholder', 'نص خانة البريد'),
    bi('newsletter_button', 'نص زر الاشتراك'), f('newsletter_action', 'رابط استقبال الاشتراكات (اختياري)', 'url'), bi('follow_us', 'نص «تابعونا»')] },
  { title: 'التواصل والترخيص', fields: [f('phone', 'الهاتف', 'text', { dir: 'ltr' }), f('email', 'البريد', 'text', { dir: 'ltr' }), bi('address', 'العنوان'),
    bi('license', 'نص الترخيص'), bi('copyright', 'حقوق النشر')] },
]

// Receipt settings (سند القبض), edited on the donations page of the admin.
export const RECEIPT_FIELDS = [
  bi('signer', 'اسم المسؤول وصفته', 'text', { help: 'يظهر تحت التوقيع، مثال: أحمد علي، المدير المالي.' }),
  f('stamp', 'صورة الختم أو التوقيع', 'image', { help: 'الأفضل PNG بخلفية شفافة. من غيرها هيتكتب إن السند صادر إلكترونيًا ولا يحتاج لتوقيع.' }),
  bi('note', 'ملاحظة أسفل السند (اختياري)', 'textarea'),
  f('from_email', 'الإيميل اللي السند بيتبعت منه', 'text', { dir: 'ltr', help: 'سيبه فاضي لو عملت ملف smtp.php. غير كده لازم يكون إيميل معمول في cPanel، ولو فاضي هيتبعت من noreply على دومين الموقع.' }),
  f('copy_email', 'نسخة من كل سند للمؤسسة على (اختياري)', 'text', { dir: 'ltr' }),
]
