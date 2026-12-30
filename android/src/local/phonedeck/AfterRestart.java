package local.phonedeck;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;

/** After the phone restarted: waits for the Wi-Fi for a moment, so the PC can open the deck again. */
public final class AfterRestart extends BroadcastReceiver {
    private static final long WAIT_MS = 45_000; // Android stops it after a minute

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        PendingResult busy = goAsync();
        WirelessDebugging wireless = new WirelessDebugging(context);
        wireless.start();
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            wireless.stop();
            busy.finish();
        }, WAIT_MS);
    }
}
