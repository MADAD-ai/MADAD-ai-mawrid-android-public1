package com.mawrid.trade;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int MAWRID_NOTIFICATION_PERMISSION_REQUEST = 1001;
    static final String MAWRID_CHANNEL_ID = "mawrid_notifications";

    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(MawridPrintPlugin.class);
        super.onCreate(savedInstanceState);

        createNotificationChannel();

        // Ask Android for notification permission as soon as the app opens.
        // This is separate from the in-app settings button and does not register FCM.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(
                    new String[]{Manifest.permission.POST_NOTIFICATIONS},
                    MAWRID_NOTIFICATION_PERMISSION_REQUEST
            );
        }
    }
    /** Create the notification channel before the first push arrives. */
    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(MAWRID_CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(
                MAWRID_CHANNEL_ID,
                getString(R.string.mawrid_channel_name),
                NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(getString(R.string.mawrid_channel_desc));
        ch.enableVibration(true);
        ch.setShowBadge(true);
        nm.createNotificationChannel(ch);
    }
}
