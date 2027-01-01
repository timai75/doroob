package io.github.timai75.masalikalbar;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.*;
import android.speech.tts.TextToSpeech;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** غلاف أصلي لتطبيق الويب: كل الملفات داخل الحزمة، فيعمل بلا شبكة من أول تشغيل. */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net", HOME = "https://" + HOST + "/index.html";
    private static final int LOC = 1, NOTIF = 2, PICK = 3, SAVE = 4;
    private WebView web;
    private FrameLayout root;
    private Ads ads;
    private TextToSpeech tts;
    private volatile boolean ttsReady;
    private ValueCallback<Uri[]> picker;
    private GeolocationPermissions.Callback geo;
    private String geoOrigin, pending;
    private boolean trackAfter, alive;
    private long lastCrash = -120_000;
    private int oldVolume = -1;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(getColor(R.color.brand));
        root = new FrameLayout(this);
        page.addView(root, new LinearLayout.LayoutParams(-1, 0, 1));
        ads = new Ads(this, page);
        setContentView(page);
        page.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) { android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); v.setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED; }
            v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            return in.consumeSystemWindowInsets();
        });
        tts = new TextToSpeech(this, s -> {
            if (s != TextToSpeech.SUCCESS) return;
            int r = tts.setLanguage(new Locale("ar", "SA"));
            if (r < 0) r = tts.setLanguage(new Locale("ar"));
            ttsReady = r >= 0;
        });
        checkWebView();
        load();
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
    }

    private void checkWebView() {
        PackageInfo p = WebView.getCurrentWebViewPackage();
        int v = 0;
        try { if (p != null) v = Integer.parseInt(p.versionName.split("\\.")[0]); } catch (RuntimeException ignored) { }
        if (v > 0 && v < 103) new AlertDialog.Builder(this).setMessage("مكوّن «Android System WebView» قديم (" + v + "). حدّثه من متجر Play ليعمل مسالك البر.").setPositiveButton("حسناً", null).show();
    }

    private void load() {
        root.removeAllViews();
        web = new WebView(this);
        alive = true;
        web.setBackgroundColor(getColor(R.color.brand));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "DoroobNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return HOST.equals(r.getUrl().getHost()) ? asset(r.getUrl().getPath()) : null; }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost())) return false;
                String k = String.valueOf(u.getScheme());
                if (Arrays.asList("https", "http", "tel", "sms", "mailto", "geo").contains(k)) try {
                    startActivity(new Intent("tel".equals(k) ? Intent.ACTION_DIAL : "sms".equals(k) ? Intent.ACTION_SENDTO : Intent.ACTION_VIEW, u));
                } catch (ActivityNotFoundException e) { toast("لا يوجد تطبيق يفتح هذا الرابط"); }
                return true;
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                alive = false;
                root.removeAllViews();
                v.destroy();
                long now = SystemClock.elapsedRealtime();
                boolean again = now - lastCrash < 120_000;
                lastCrash = now;
                if (!again) { load(); return true; } // غالباً نقص ذاكرة عابر
                new AlertDialog.Builder(MainActivity.this).setMessage("توقف عرض الخريطة. أغلق التطبيقات الأخرى وحدّث «Android System WebView» ثم أعد المحاولة.").setCancelable(false).setPositiveButton("إعادة المحاولة", (x, y) -> load()).setNegativeButton("إغلاق", (x, y) -> finish()).show();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (hasLoc()) { cb.invoke(origin, true, false); return; }
                geo = cb; geoOrigin = origin; askLoc();
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picker != null) picker.onReceiveValue(null);
                picker = cb;
                try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK); } // امتداد gpx بلا نوع موحد
                catch (ActivityNotFoundException e) { picker = null; cb.onReceiveValue(null); }
                return true;
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(HOME);
    }

    private static final Map<String, String> MIME = Map.of("html", "text/html", "js", "text/javascript", "css", "text/css", "json", "application/json", "png", "image/png", "woff2", "font/woff2", "webmanifest", "application/manifest+json");
    private WebResourceResponse asset(String path) {
        String p = path == null || path.equals("/") ? "index.html" : path.substring(1), t = MIME.getOrDefault(p.substring(p.lastIndexOf('.') + 1), "application/octet-stream");
        boolean text = t.startsWith("text/") || t.contains("json");
        try { return new WebResourceResponse(t, text ? "utf-8" : null, 200, "OK", Map.of("Cache-Control", "no-cache"), getAssets().open(p)); }
        catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(), new ByteArrayInputStream(new byte[0])); }
    }

    private boolean hasLoc() { return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }
    private void askLoc() { requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, LOC); }
    private void track() {
        if (!hasLoc()) { trackAfter = true; if (geo == null) askLoc(); return; }
        trackAfter = false;
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIF);
        startForegroundService(new Intent(this, TrackService.class));
    }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] g) {
        if (code != LOC) return;
        boolean ok = hasLoc();
        if (geo != null) { geo.invoke(geoOrigin, ok, false); geo = null; }
        if (ok && trackAfter) track();
        if (!ok) { trackAfter = false; toast("اسمح بالموقع الدقيق من إعدادات التطبيق لتعمل الملاحة والتسجيل"); }
    }

    @Override protected void onActivityResult(int code, int res, Intent d) {
        Uri u = res == RESULT_OK && d != null ? d.getData() : null;
        if (code == PICK && picker != null) { picker.onReceiveValue(u == null ? null : new Uri[]{u}); picker = null; }
        if (code == SAVE && pending != null) {
            if (u != null) try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(pending.getBytes(StandardCharsets.UTF_8)); toast("حُفظ الملف"); } catch (IOException | RuntimeException e) { toast("تعذّر حفظ الملف"); }
            pending = null;
        }
    }
    @Override public void onBackPressed() { back(); } // أندرويد 12 وأقدم
    private void back() {
        if (!alive) { moveTaskToBack(true); return; }
        boolean[] done = {false};
        Runnable leave = () -> { if (!done[0]) { done[0] = true; moveTaskToBack(true); } };
        root.postDelayed(leave, 1500); // لو علقت الصفحة يبقى زر الرجوع يعمل
        web.evaluateJavascript("!!(window.__back&&window.__back())", r -> { if ("true".equals(r)) done[0] = true; else leave.run(); });
    }
    @Override protected void onResume() { super.onResume(); ads.resume(); }
    @Override protected void onPause() { ads.pause(); super.onPause(); }
    @Override protected void onStop() { beacon(false); super.onStop(); }
    @Override protected void onDestroy() { ads.destroy(); root.removeAllViews(); tts.shutdown(); web.destroy(); super.onDestroy(); }
    /** أعلى سطوع وصوت أثناء إشارة الاستغاثة، ثم إعادتهما كما كانا. */
    private void beacon(boolean on) {
        WindowManager.LayoutParams p = getWindow().getAttributes();
        p.screenBrightness = on ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_FULL : WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
        getWindow().setAttributes(p);
        android.media.AudioManager m = getSystemService(android.media.AudioManager.class);
        int s = android.media.AudioManager.STREAM_MUSIC;
        try {
            if (on && oldVolume < 0) { oldVolume = m.getStreamVolume(s); m.setStreamVolume(s, m.getStreamMaxVolume(s), 0); }
            else if (!on && oldVolume >= 0) { m.setStreamVolume(s, oldVolume, 0); oldVolume = -1; }
        } catch (SecurityException ignored) { } // وضع عدم الإزعاج قد يمنع تغيير الصوت
    }
    private void toast(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }

    /** ما لا يوفره WebView: الصوت، الحفظ، المشاركة، إبقاء الشاشة، والتسجيل في الخلفية. */
    private class Bridge {
        @JavascriptInterface public void speak(String t) { if (ttsReady) tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, "n"); }
        @JavascriptInterface public boolean canSpeak() { return ttsReady; }
        @JavascriptInterface public void hush() { tts.stop(); }
        @JavascriptInterface public void keepAwake(boolean on) { runOnUiThread(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }); }
        @JavascriptInterface public void signal(boolean on) { runOnUiThread(() -> beacon(on)); }
        @JavascriptInterface public void sms(String nums, String text) { runOnUiThread(() -> {
            try {
                org.json.JSONArray a = new org.json.JSONArray(nums);
                StringBuilder to = new StringBuilder();
                for (int i = 0; i < a.length(); i++) to.append(i == 0 ? "" : "samsung".equalsIgnoreCase(Build.MANUFACTURER) ? "," : ";").append(a.getString(i));
                startActivity(new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(to.toString(), "+,;"))).putExtra("sms_body", text));
            } catch (ActivityNotFoundException | org.json.JSONException e) { toast("لا يوجد تطبيق رسائل على هذا الجهاز"); }
        }); }
        @JavascriptInterface public void copy(String t) { runOnUiThread(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("مسالك البر", t))); }
        @JavascriptInterface public void share(String t) { runOnUiThread(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t), null))); }
        @JavascriptInterface public void saveFile(String name, String text) { runOnUiThread(() -> { pending = text; try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, name), SAVE); } catch (ActivityNotFoundException e) { pending = null; toast("لا يوجد تطبيق ملفات"); } }); }
        @JavascriptInterface public void startTrack(boolean fresh) { if (fresh) TrackService.clear(MainActivity.this); runOnUiThread(MainActivity.this::track); }
        @JavascriptInterface public void stopTrack() { stopService(new Intent(MainActivity.this, TrackService.class)); }
        @JavascriptInterface public void ads(boolean on) { runOnUiThread(() -> ads.show(on)); }
        @JavascriptInterface public boolean adPrivacy() { return ads.hasPrivacyOptions(); }
        @JavascriptInterface public void openAdPrivacy() { runOnUiThread(() -> ads.privacyOptions()); }
        @JavascriptInterface public String drainTrack() { return TrackService.drain(MainActivity.this); }
    }
}
