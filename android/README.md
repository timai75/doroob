# دروب لأندرويد

غلاف أصلي (WebView) يحمل مجلد `app/` كاملاً داخل الحزمة، فيعمل بلا شبكة من أول تشغيل. يضيف: التسجيل والشاشة مقفلة، الصوت العربي من محرك الجهاز، حفظ GPX والمشاركة.

- الحد الأدنى: أندرويد 8، ومكوّن Android System WebView إصدار 103 أو أحدث.
- البناء (JDK 17+، وGradle 8.11+، وAndroid SDK 35):

```
export ANDROID_HOME=... DOROOB_KEYSTORE=/path/doroob.keystore DOROOB_KEYSTORE_PASSWORD=...
cd android && gradle assembleRelease
```

الناتج: `app/build/outputs/apk/release/app-release.apk`.

مفتاح التوقيع ليس في المستودع. التحديثات لا تُثبَّت فوق النسخة السابقة إلا إذا وُقّعت بالمفتاح نفسه. ارفع `versionCode` مع كل إصدار.
