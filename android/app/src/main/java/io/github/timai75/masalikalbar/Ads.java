package io.github.timai75.masalikalbar;

import android.app.Activity;
import android.os.SystemClock;
import android.view.*;
import android.widget.*;
import com.google.android.gms.ads.*;
import com.google.android.ump.*;

/** بانر واحد أسفل الخريطة. يختفي أثناء الملاحة وفي صفحة الطوارئ، ولا يشغل مكاناً بلا شبكة. */
class Ads {
    private final Activity act;
    private final LinearLayout box;
    private final ConsentInformation consent;
    private AdView ad;
    private boolean wanted = true, loaded, started;
    private long tried = -60_000;

    Ads(Activity a, LinearLayout parent) {
        act = a;
        box = new LinearLayout(a);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(0xFFF3EFE8);
        box.setVisibility(View.GONE);
        TextView t = new TextView(a); // يفصل الإعلان عن أزرار الخريطة
        t.setText("إعلان"); t.setTextSize(11); t.setTextColor(0xFF5C5248); t.setGravity(Gravity.CENTER); t.setPadding(0, 6, 0, 6);
        box.addView(t, new LinearLayout.LayoutParams(-1, -2));
        parent.addView(box, new LinearLayout.LayoutParams(-1, -2));
        consent = UserMessagingPlatform.getConsentInformation(a);
    }

    /** يُستدعى عند كل عودة للتطبيق: الموافقة أولاً (حيث يلزم)، ثم التحميل. */
    void resume() {
        if (ad != null) ad.resume();
        if (started) { load(); return; }
        consent.requestConsentInfoUpdate(act, new ConsentRequestParameters.Builder().build(),
            () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(act, e -> start()), e -> start());
    }
    void pause() { if (ad != null) ad.pause(); }
    void destroy() { if (ad != null) ad.destroy(); }

    private void start() {
        if (started || act.isDestroyed() || !consent.canRequestAds()) return;
        started = true;
        // رقابة أبوية لكل المستخدمين: تصنيف «لجميع الأعمار» ومعاملة الأطفال (بلا إعلانات مخصصة). تُضبط قبل أي طلب إعلان.
        MobileAds.setRequestConfiguration(new RequestConfiguration.Builder()
            .setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_G)
            .setTagForChildDirectedTreatment(RequestConfiguration.TAG_FOR_CHILD_DIRECTED_TREATMENT_TRUE).build());
        new Thread(() -> MobileAds.initialize(act.getApplicationContext(), s -> act.runOnUiThread(this::load))).start();
    }

    private void load() {
        if (!wanted || loaded || act.isDestroyed() || SystemClock.elapsedRealtime() - tried < 60_000) return;
        tried = SystemClock.elapsedRealtime();
        if (ad == null) {
            ad = new AdView(act);
            ad.setAdUnitId(act.getString(R.string.admob_banner));
            android.util.DisplayMetrics m = act.getResources().getDisplayMetrics();
            ad.setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(act, (int) (m.widthPixels / m.density)));
            ad.setAdListener(new AdListener() {
                @Override public void onAdLoaded() { loaded = true; apply(); }
                @Override public void onAdFailedToLoad(LoadAdError e) { android.util.Log.i("DoroobAds", e.getCode() + " " + e.getMessage()); if (!loaded) apply(); }
            });
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-2, -2);
            p.gravity = Gravity.CENTER_HORIZONTAL;
            box.addView(ad, p);
        }
        ad.loadAd(new AdRequest.Builder().build());
    }

    void show(boolean on) {
        wanted = on;
        if (ad != null) { if (on) ad.resume(); else ad.pause(); }
        apply();
        if (on && started) load();
    }
    private void apply() { box.setVisibility(wanted && loaded ? View.VISIBLE : View.GONE); }

    boolean hasPrivacyOptions() { return consent.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED; }
    void privacyOptions() { UserMessagingPlatform.showPrivacyOptionsForm(act, e -> { }); }
}
