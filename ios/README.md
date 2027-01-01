# مسالك البر لآيفون

غلاف أصلي (WKWebView) يحمل مجلد `app/` كاملاً، فيعمل بلا شبكة. يضيف: موقع CoreLocation، والتسجيل والشاشة مقفلة، والصوت العربي، وحفظ GPX والمشاركة، والإعلانات. الحد الأدنى iOS 16.4.

- على Mac: `brew install xcodegen && cd ios && xcodegen && open Masalik.xcodeproj`، واختر فريقك في Signing.
- الفحص الآلي: `.github/workflows/ios.yml` يبني التطبيق ويشغّل `ci/selftest.js` على محاكي، والنتائج في الفروع التي تبدأ بـ`ios-ci`.

## الرفع إلى App Store بلا جهاز Mac
1. اشترك في Apple Developer Program (رسوم سنوية): https://developer.apple.com/programs/
2. في App Store Connect أنشئ تطبيقاً بالمعرّف `io.github.timai75.masalikalbar`، بعد تسجيل المعرّف في Certificates, Identifiers & Profiles.
3. Users and Access > Integrations: أنشئ مفتاح App Store Connect API بدور Admin، ونزّل ملف `.p8`.
4. في المستودع: Settings > Secrets and variables > Actions، أضف `APPLE_TEAM_ID` و`ASC_KEY_ID` و`ASC_ISSUER_ID` و`ASC_KEY_P8`. لا تضعها في أي مكان آخر.
5. Actions > iOS TestFlight > Run workflow. يظهر التطبيق في TestFlight بعد معالجته.

## قبل الإطلاق للعموم
- أضف تطبيق iOS في AdMob (معرّفاه غير معرّفي أندرويد)، وضعهما في `project.yml`.
- اشتراك Open-Meteo التجاري، ومفتاح Esri، ومراجعة أرقام الطوارئ.
- App Privacy: أعلن بيانات AdMob (Coarse Location وDevice ID وProduct Interaction وAdvertising Data وCrash/Performance Data)، والموقع التقريبي للطقس، بلا تتبع (Tracking: No). طابقها مع https://developers.google.com/admob/ios/privacy/data-disclosure
- سياسة الخصوصية: https://timai75.github.io/doroob/privacy.html
- ملاحظة للمراجع: التسجيل في الخلفية يبدأ بزر «تسجيل» ويتوقف بزر الإيقاف.
