package local.phonedeck;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

/**
 * A frame around the page from the PC: full screen, sideways, and the screen stays on. Everything
 * on the page, and everything it can do, comes from the PC.
 */
public final class MainActivity extends Activity {
    private static final String HOME = "http://localhost:8484/";
    private static final long RETRY_MS = 2000;

    private final Handler later = new Handler(Looper.getMainLooper());
    private WebView page;
    private TextView waiting;
    private boolean failed;
    private WirelessDebugging wireless;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        page = new WebView(this);
        page.setBackgroundColor(getColor(R.color.night));
        page.setOverScrollMode(View.OVER_SCROLL_NEVER);
        page.setOnLongClickListener(view -> true); // no text selection
        page.setHapticFeedbackEnabled(false);
        page.getSettings().setJavaScriptEnabled(true);
        page.getSettings().setTextZoom(100); // the page chooses its own sizes
        page.getSettings().setAllowContentAccess(false);
        // The page uses this name to know that it doesn't have to ask for full screen.
        page.getSettings().setUserAgentString(page.getSettings().getUserAgentString() + " PhoneDeckApp");
        page.setWebViewClient(new Client());

        waiting = new TextView(this);
        waiting.setText("Waiting for the PC\n\nThe deck comes by itself when the PC is on and the phone is on the cable or on your Wi-Fi.");
        waiting.setTextColor(0xFFF1E7D0);
        waiting.setTextSize(20);
        waiting.setGravity(Gravity.CENTER);
        waiting.setBackgroundColor(getColor(R.color.night));

        FrameLayout both = new FrameLayout(this);
        both.addView(page);
        both.addView(waiting);
        setContentView(both);
        fillScreen();
        open(getIntent());
        wireless = new WirelessDebugging(this);
        wireless.start();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.hasExtra("code")) open(intent);
    }

    /** The PC starts the app with a code that pairs it once. Opened by hand, it is paired already. */
    private void open(Intent intent) {
        String code = intent.getStringExtra("code");
        boolean valid = code != null && code.matches("[0-9a-f]{16,64}");
        later.removeCallbacksAndMessages(null);
        page.loadUrl(valid ? HOME + "pair?code=" + code : HOME);
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !request.getUrl().toString().startsWith(HOME); // nothing but the deck
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            failed = true;
            waiting.setVisibility(View.VISIBLE);
            later.removeCallbacksAndMessages(null);
            later.postDelayed(() -> {
                failed = false;
                page.loadUrl(HOME);
            }, RETRY_MS);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!failed) waiting.setVisibility(View.GONE);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            recreate(); // Android took back the memory; start again
            return true;
        }
    }

    private void fillScreen() {
        getWindow().setDecorFitsSystemWindows(false);
        WindowInsetsController bars = getWindow().getDecorView().getWindowInsetsController();
        if (bars == null) return;
        bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsets.Type.systemBars());
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) fillScreen();
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // remember the pairing
    }

    @Override
    public void onBackPressed() {
        // Back does nothing, so a wrong swipe doesn't close the deck. Home still works.
    }

    @Override
    protected void onDestroy() {
        wireless.stop();
        later.removeCallbacksAndMessages(null);
        page.destroy();
        super.onDestroy();
    }
}
