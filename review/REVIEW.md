# مراجعة أمنية — حالة السيرفر الحقيقي
آخر تحديث: ٣٠ ديسمبر ٢٠٢٦، ٤:٤٧ م (القاهرة) — بواسطة Instinct

## firestore.rules
- fursan-restaurant: ٤٧٠ سطر، sha256 07dd9462…، آخر نشر ٢٩/١٢ ١١:١٧ ص.
- الريبو على main **مطابق بالبايت** للمنشور (نفس الـsha). الريبو مش قديم.
- forsan-testing: ٥٥١ سطر، ٨٠ سطر زيادة (حماية سجل فلوس فواتير العيادة: moneyLogOk / itemOk / createdByLocked). مش موجودة في الريبو.

## Storage
مقفول على المشروعين — «Storage requires a billing account (Blaze)». صفر ملفات، مفيش storage.rules.

## Cloud Functions
صفر. محتاجة خطة Blaze. مفيش فولدر functions في أي ريبو.

## App Check
مقفول على المشروعين ومتعملّهوش setup. مش ناقص تفعيل — ناقص تسجيل التطبيق ومفتاح reCAPTCHA.
متسق مع cloud-config.js: appCheck { enabled: false, siteKey: "" }.

## رقم الواتساب
subscription.js سطر ٢١: wa = 20101228795861 والمفروض 201228795861 (زيادة «10»).
الرقم التاني 201021332453 سليم. الإصلاح على فرع review/wa-number في الريبوهين.

## الريبوهات
- abu-mazen: خاص، موجود، متاح.
- fursan-report: خاص، موجود، متاح.
- forsan-gym: موجود، من غير قاعدة Firestore.
- مفيش .firebaserc في أي ريبو.
