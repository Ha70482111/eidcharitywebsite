<?php
// إعدادات بوابة الدفع SkipCash
// 1) انسخ الملف ده في نفس الفولدر (api) باسم: skipcash.php
// 2) اكتب بياناتك بين علامتي التنصيص، من لوحة تاجر SkipCash. ماتغيرش أي حاجة تانية.
// الملف skipcash.php سري: ماتبعتوش لحد وماترفعوش على GitHub. تحديث الموقع مابيمسحوش.
return [
    'mode' => 'sandbox',        // sandbox = تجربة من غير فلوس حقيقية، live = دفع حقيقي
    'client_id' => '',
    'key_id' => '',
    'key_secret' => '',
    'webhook_key' => '',
];
