package local.phonedeck;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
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
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * A frame around the page from the PC: full screen, sideways, and the screen stays on. Everything
 * on the page, and everything it can do, comes from the PC. The one thing it does itself is to turn the
 * PC on, because then there is no PC to ask.
 */
public final class MainActivity extends Activity {
    private static final String HOME = "http://localhost:8484/";
    private static final String TURN_ON = "phonedeck:wake"; // the page opens this for its button
    private static final long RETRY_MS = 2000;
    private static final long PATIENCE_MS = 90000; // for the PC to start, before it can be tried again
    private static final int PAPER = 0xFFF1E7D0;
    private static final int AMBER = 0xFFF0B53C;
    private static final int INK = 0xFF1F1A10;

    private final Handler later = new Handler(Looper.getMainLooper());
    private WebView page;
    private LinearLayout waiting;
    private TextView says;
    private TextView turnOn;
    private PcSwitch pc;
    private long asked = -PATIENCE_MS; // when it last sent the signal
    private boolean noWifi; // at the last tap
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
        // The page uses this name to know that it doesn't have to ask for full screen. From 2 on, the app can
        // turn the PC on.
        page.getSettings().setUserAgentString(page.getSettings().getUserAgentString() + " PhoneDeckApp/2");
        page.setWebViewClient(new Client());

        pc = new PcSwitch(this, HOME);
        makeWaiting();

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

    /** What is there while the page can't load, such as after a restart of the phone while the PC is off. */
    private void makeWaiting() {
        int space = Math.round(24 * getResources().getDisplayMetrics().density);
        says = new TextView(this);
        says.setTextColor(PAPER);
        says.setTextSize(20);
        says.setGravity(Gravity.CENTER);
        turnOn = new TextView(this);
        turnOn.setText("Turn on the PC");
        turnOn.setTextColor(INK);
        turnOn.setTextSize(24);
        turnOn.setBackgroundColor(AMBER);
        turnOn.setPadding(2 * space, space, 2 * space, space);
        turnOn.setOnClickListener(view -> {
            noWifi = !pc.turnOn();
            if (!noWifi) asked = SystemClock.elapsedRealtime();
            drawWaiting();
        });
        waiting = new LinearLayout(this);
        waiting.setOrientation(LinearLayout.VERTICAL);
        waiting.setGravity(Gravity.CENTER);
        waiting.setBackgroundColor(getColor(R.color.night));
        waiting.setPadding(space, space, space, space);
        waiting.addView(says);
        LinearLayout.LayoutParams below = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        below.topMargin = space;
        waiting.addView(turnOn, below);
        drawWaiting();
    }

    private void drawWaiting() {
        boolean starting = SystemClock.elapsedRealtime() - asked < PATIENCE_MS;
        if (noWifi) says.setText("The phone isn't on your Wi-Fi\n\nIt needs your Wi-Fi at home to turn on the PC.");
        else if (starting) says.setText("Turning on the PC\n\nSign in to Windows when it is on. Your buttons can take a few minutes to come back.");
        else says.setText("Waiting for the PC\n\nThe deck comes by itself when the PC is on and the phone is on the cable or on your Wi-Fi.");
        turnOn.setVisibility(pc.isKnown() && !starting ? View.VISIBLE : View.GONE);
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
            String url = request.getUrl().toString();
            if (url.equals(TURN_ON)) {
                view.evaluateJavascript("window.dispatchEvent(new CustomEvent('wake', { detail: " + pc.turnOn() + " }))", null);
                return true;
            }
            return !url.startsWith(HOME); // nothing but the deck
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            failed = true;
            drawWaiting();
            waiting.setVisibility(View.VISIBLE);
            later.removeCallbacksAndMessages(null);
            later.postDelayed(() -> {
                failed = false;
                page.loadUrl(HOME);
            }, RETRY_MS);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (failed) return;
            waiting.setVisibility(View.GONE);
            asked = -PATIENCE_MS;
            noWifi = false;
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
