<?php
// إعدادات صندوق البريد اللي سندات القبض بتتبعت منه
// 1) انسخ الملف ده في نفس الفولدر (api) باسم: smtp.php
// 2) اكتب بيانات صندوق البريد بين علامتي التنصيص. هتلاقيها في cPanel ← Email Accounts ← Connect Devices.
// الملف smtp.php سري: ماتبعتوش لحد وماترفعوش على GitHub. تحديث الموقع مابيمسحوش.
return [
    'host' => '',        // Outgoing Server من قسم Secure SSL/TLS Settings
    'port' => 465,       // SMTP Port
    'user' => '',        // الإيميل كامل
    'password' => '',    // باسورد الإيميل نفسه
];
