# دليل النشر في Google Play

الحزمة: `masalik-albar-1.0.1.aab`. اسم الحزمة `io.github.timai75.masalikalbar`، ولا يمكن تغييره بعد أول رفع.

## قبل الإطلاق للعموم
1. **الاسم:** تأكد أن «مسالك البر» غير مستخدم في المتجر ولا مسجل علامةً تجارية.
2. **الإعلانات:** ضع معرّفي AdMob الحقيقيين في `android/gradle.properties`. الحالية تجريبية، وتصلح للاختبار المغلق فقط.
3. **التراخيص:** اشتراك Open-Meteo التجاري، وحساب ومفتاح Esri.
4. **أرقام الطوارئ:** راجعها من مصدر رسمي.
5. **جرّب التطبيق على جوال حقيقي**: الخريطة، والملاحة، والصوت، والتسجيل والشاشة مقفلة.

## الخطوات
1. أنشئ حساب مطوّر في play.google.com/console وأكمل التحقق من الهوية.
2. أنشئ تطبيقاً: اللغة العربية، تطبيق، مجاني.
3. Testing > Closed testing: ارفع ملف aab. الحسابات الشخصية الجديدة تحتاج 12 مختبراً مشتركين 14 يوماً متصلة قبل طلب الإطلاق.
4. Main store listing: النصوص من `listing-ar.txt` و`listing-en.txt`، ثم `icon-512.png` و`feature-graphic.png` ومجلد `screenshots` (مجلد `screenshots-ios` لـ App Store).
5. App content: استخدم الإجابات التالية.

## إجابات App content
| القسم | الإجابة |
|---|---|
| Privacy policy | https://timai75.github.io/doroob/privacy.html |
| App access | كل الوظائف متاحة بلا تسجيل دخول |
| Ads | نعم |
| Advertising ID | لا يستخدمه (الإذن محذوف من الحزمة) |
| Target audience | 18 فأكثر. اختيار أعمار أصغر يفرض سياسة العائلات |
| Government app / Financial / Health / News | لا |
| Content rating | فئة الأدوات أو المرافق، ولا عنف ولا قمار ولا محتوى ينشئه المستخدمون. لا يشارك الموقع مع مستخدمين آخرين |
| Category | Maps & Navigation |

## Data safety
يجمع أو يشارك بيانات: **نعم**. مشفّرة أثناء النقل: **نعم**. إنشاء حساب: **لا**.

| النوع | جمع | مشاركة | الغرض | المصدر |
|---|---|---|---|---|
| Approximate location | نعم | نعم | وظائف التطبيق، الإعلانات | الطقس (إحداثيات مقرّبة إلى 10 كم)، وعنوان IP في AdMob |
| App interactions | نعم | نعم | الإعلانات، التحليلات، منع الاحتيال | AdMob |
| Crash logs وDiagnostics | نعم | نعم | الإعلانات، التحليلات، منع الاحتيال | AdMob |
| Device or other IDs | نعم | نعم | الإعلانات، التحليلات، منع الاحتيال | AdMob (معرّف مجموعة التطبيقات) |

الموقع الدقيق والرحلات والأماكن المحفوظة لا تغادر الجهاز، فلا تُعلن كبيانات مجموعة. طابق الجدول مع صفحة Google قبل الإرسال: https://developers.google.com/admob/android/privacy/play-data-disclosure

## Foreground service (Location)
يطلب Play وصفاً وفيديو قصيراً.

الوصف (انسخه):
> The user taps "Record trip" to record a GPS track while driving off-road. Recording must continue with the screen locked, otherwise the track used to return safely would have gaps. A persistent notification is shown, and the user stops recording with the stop button.

الفيديو: افتح «رحلاتي وأماكني»، ابدأ التسجيل، اقفل الشاشة، أظهر الإشعار، ثم افتح التطبيق وأوقف التسجيل.

لا يطلب التطبيق إذن الموقع في الخلفية (ACCESS_BACKGROUND_LOCATION).

## التوقيع
عند أول رفع اقبل Play App Signing. مفتاحك الحالي يصبح مفتاح الرفع، فاحتفظ به. إن وقّعت Google التطبيق بمفتاح جديد فلن يُثبَّت فوق نسخة APK التي جرّبتها: صدّر رحلاتك GPX، واحذفها، ثم ثبّت من المتجر.

## بعد الإطلاق
- اربط التطبيق في AdMob بصفحته في المتجر.
- يحتاج AdMob ملف `app-ads.txt` في جذر موقع المطوّر، أي `https://timai75.github.io/app-ads.txt`، ويلزمه مستودع باسم `timai75.github.io`.
- ارفع `versionCode` مع كل تحديث.
