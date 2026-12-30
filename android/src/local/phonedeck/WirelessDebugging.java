package local.phonedeck;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

/**
 * Android turns Wireless debugging off when the phone restarts or loses the Wi-Fi. This turns it on
 * again, so the PC can come back without the cable. It does nothing until the PC has granted the
 * permission for it, which "Use Wi-Fi.cmd" does. It changes no other setting.
 */
final class WirelessDebugging extends ConnectivityManager.NetworkCallback {
    private static final String SETTING = "adb_wifi_enabled";
    private static final long CHECK_MS = 5000;
    private static final int TRIES = 2; // on a Wi-Fi that isn't allowed, each try makes Android ask

    private final Context context;
    private final ConnectivityManager networks;
    private final Handler later = new Handler(Looper.getMainLooper());
    private boolean onWifi;
    private int tries;

    WirelessDebugging(Context context) {
        this.context = context.getApplicationContext();
        networks = this.context.getSystemService(ConnectivityManager.class);
    }

    void start() {
        NetworkRequest wifi = new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build();
        networks.registerNetworkCallback(wifi, this, later);
        later.postDelayed(this::check, CHECK_MS);
    }

    void stop() {
        networks.unregisterNetworkCallback(this);
        later.removeCallbacksAndMessages(null);
    }

    @Override
    public void onAvailable(Network network) {
        onWifi = true;
        tries = TRIES;
    }

    @Override
    public void onLost(Network network) {
        onWifi = false;
    }

    private void check() {
        later.postDelayed(this::check, CHECK_MS);
        if (!onWifi || context.checkSelfPermission(Manifest.permission.WRITE_SECURE_SETTINGS) != PackageManager.PERMISSION_GRANTED) return;
        if (Settings.Global.getInt(context.getContentResolver(), SETTING, 0) == 1) {
            tries = TRIES;
        } else if (tries > 0) {
            tries--;
            Settings.Global.putInt(context.getContentResolver(), SETTING, 1);
        }
    }
}
