package io.github.timai75.masalikalbar;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.location.*;
import android.os.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** يسجّل الرحلة والشاشة مقفلة. يكتب النقاط في ملف تقرؤه الواجهة عند عودتها. */
public class TrackService extends Service implements LocationListener {
    private static final Object LOCK = new Object();
    private static final String CH = "track";
    private PowerManager.WakeLock wake;

    static File file(Context c) { return new File(c.getFilesDir(), "track.csv"); }
    static void clear(Context c) { synchronized (LOCK) { file(c).delete(); } }
    /** يعيد النقاط المتراكمة بصيغة JSON ثم يفرغ الملف. */
    static String drain(Context c) {
        synchronized (LOCK) {
            File f = file(c);
            if (f.length() == 0) return "[]";
            StringBuilder s = new StringBuilder("[");
            try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
                for (String l; (l = r.readLine()) != null; ) if (l.endsWith("]")) s.append(s.length() > 1 ? "," : "").append(l);
            } catch (IOException e) { return "[]"; }
            f.delete();
            return s.append("]").toString();
        }
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent in, int flags, int id) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CH, "تسجيل الرحلة", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CH).setSmallIcon(R.drawable.ic_track).setContentTitle("مسالك البر يسجّل رحلتك").setContentText("اضغط للعودة إلى الخريطة").setContentIntent(open).setOngoing(true).build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION); else startForeground(1, n);
            if (checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) != android.content.pm.PackageManager.PERMISSION_GRANTED) { stopSelf(); return START_NOT_STICKY; }
            if (wake == null) {
                wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "doroob:track");
                wake.acquire(24 * 3600 * 1000L);
                getSystemService(LocationManager.class).requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 3, this);
            }
        } catch (RuntimeException e) { stopSelf(); return START_NOT_STICKY; } // لا إذن موقع أو لا GPS
        return START_STICKY;
    }

    @Override public void onLocationChanged(Location l) {
        String s = String.format(Locale.US, "[%.6f,%.6f,%s,%.2f,%.1f,%d]\n", l.getLongitude(), l.getLatitude(), l.hasAltitude() ? String.valueOf(Math.round(l.getAltitude())) : "null", l.getSpeed(), l.getAccuracy(), l.getTime());
        synchronized (LOCK) { try (FileOutputStream o = new FileOutputStream(file(this), true)) { o.write(s.getBytes(StandardCharsets.UTF_8)); } catch (IOException ignored) { } }
    }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }
    @Override public void onStatusChanged(String p, int s, Bundle b) { }

    @Override public void onDestroy() {
        getSystemService(LocationManager.class).removeUpdates(this);
        if (wake != null && wake.isHeld()) wake.release();
        super.onDestroy();
    }
}
