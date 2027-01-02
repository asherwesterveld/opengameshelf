package org.opengameshelf.app;

import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import androidx.mediarouter.app.MediaRouteChooserDialog;
import androidx.mediarouter.app.MediaRouteControllerDialog;
import androidx.mediarouter.media.MediaRouteSelector;
import com.getcapacitor.BridgeActivity;
import com.google.android.gms.cast.framework.CastContext;
import com.google.android.gms.cast.framework.CastSession;
import com.google.android.gms.cast.framework.SessionManager;
import com.google.android.gms.cast.framework.SessionManagerListener;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final String CAST_NAMESPACE = "urn:x-cast:org.opengameshelf.game";
    private CastContext castContext;
    private SessionManagerListener<CastSession> castListener;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new OgsNativeBridge(), "OgsNative");
        }
        initCast();
        forwardDeepLink(getIntent());
    }

    private void initCast() {
        try {
            castContext = CastContext.getSharedInstance(this);
            castListener = new SessionManagerListener<CastSession>() {
                @Override public void onSessionStarting(CastSession session) {}
                @Override public void onSessionStarted(CastSession session, String sessionId) {
                    emitCastState(session);
                }
                @Override public void onSessionStartFailed(CastSession session, int error) {
                    emitCastState(null);
                }
                @Override public void onSessionEnding(CastSession session) {}
                @Override public void onSessionEnded(CastSession session, int error) {
                    emitCastState(null);
                }
                @Override public void onSessionResuming(CastSession session, String sessionId) {}
                @Override public void onSessionResumed(CastSession session, boolean wasSuspended) {
                    emitCastState(session);
                }
                @Override public void onSessionResumeFailed(CastSession session, int error) {
                    emitCastState(null);
                }
                @Override public void onSessionSuspended(CastSession session, int reason) {}
            };
            castContext.getSessionManager().addSessionManagerListener(castListener, CastSession.class);
        } catch (Exception ignored) {
            castContext = null;
        }
    }

    private void emitCastState(CastSession session) {
        boolean connected = session != null && session.isConnected();
        String deviceName = "";
        if (connected && session.getCastDevice() != null && session.getCastDevice().getFriendlyName() != null) {
            deviceName = session.getCastDevice().getFriendlyName();
        }
        String js = "window.dispatchEvent(new CustomEvent('ogs-cast-state',{detail:{connected:"
            + connected + ",deviceName:" + JSONObject.quote(deviceName) + "}}));";
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }

    @Override
    public void onDestroy() {
        if (castContext != null && castListener != null) {
            try {
                castContext.getSessionManager().removeSessionManagerListener(castListener, CastSession.class);
            } catch (Exception ignored) {
                // ignore teardown errors
            }
        }
        super.onDestroy();
    }

    private class OgsNativeBridge {
        @JavascriptInterface
        public void setCastAppId(String appId) {
            String clean = (appId != null) ? appId.trim() : "";
            if (clean.isEmpty()) return;
            SharedPreferences prefs = getSharedPreferences(CastOptionsProvider.PREFS_NAME, MODE_PRIVATE);
            prefs.edit().putString(CastOptionsProvider.KEY_APP_ID, clean).apply();
            runOnUiThread(() -> {
                if (castContext != null) {
                    try {
                        castContext.setReceiverApplicationId(clean);
                    } catch (Exception ignored) {
                        // ignore if unsupported
                    }
                }
            });
        }

        @JavascriptInterface
        public void openCastPicker() {
            runOnUiThread(() -> {
                if (castContext == null) initCast();
                if (castContext == null) return;
                try {
                    CastSession session = castContext.getSessionManager().getCurrentCastSession();
                    if (session != null && session.isConnected()) {
                        MediaRouteControllerDialog dialog = new MediaRouteControllerDialog(MainActivity.this);
                        dialog.show();
                    } else {
                        MediaRouteSelector selector = castContext.getMergedSelector();
                        if (selector != null) {
                            MediaRouteChooserDialog dialog = new MediaRouteChooserDialog(MainActivity.this);
                            dialog.setRouteSelector(selector);
                            dialog.show();
                        }
                    }
                } catch (Exception ignored) {
                    // ignore dialog errors
                }
            });
        }

        @JavascriptInterface
        public void sendCastMessage(String json) {
            if (json == null || json.isEmpty() || castContext == null) return;
            runOnUiThread(() -> {
                try {
                    CastSession session = castContext.getSessionManager().getCurrentCastSession();
                    if (session != null && session.isConnected()) {
                        session.sendMessage(CAST_NAMESPACE, json);
                    }
                } catch (Exception ignored) {
                    // ignore transient send errors
                }
            });
        }

        @JavascriptInterface
        public void stopCast() {
            if (castContext == null) return;
            runOnUiThread(() -> {
                try {
                    SessionManager mgr = castContext.getSessionManager();
                    mgr.endCurrentSession(true);
                } catch (Exception ignored) {
                    // ignore stop errors
                }
            });
        }

        @JavascriptInterface
        public void share(String title, String text, String url) {
            StringBuilder body = new StringBuilder();
            if (text != null && !text.isEmpty()) body.append(text);
            if (url != null && !url.isEmpty()) {
                if (body.length() > 0) body.append("\n");
                body.append(url);
            }
            if (body.length() == 0) return;
            String chooserTitle = (title != null && !title.isEmpty()) ? title : "Share";
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                if (title != null && !title.isEmpty()) {
                    send.putExtra(Intent.EXTRA_SUBJECT, title);
                }
                send.putExtra(Intent.EXTRA_TEXT, body.toString());
                startActivity(Intent.createChooser(send, chooserTitle));
            });
        }

        @JavascriptInterface
        public void shareFile(String title, String filename, String content) {
            if (content == null || content.isEmpty()) return;
            String rawName = (filename != null) ? filename.replaceAll("[^A-Za-z0-9._-]", "") : "";
            String safeName = rawName.isEmpty() ? "ogs-live.log" : rawName;
            String chooserTitle = (title != null && !title.isEmpty()) ? title : "Share log";
            runOnUiThread(() -> {
                try {
                    File outFile = new File(getCacheDir(), safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(content.getBytes(StandardCharsets.UTF_8));
                    }
                    Uri uri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        outFile
                    );
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("text/plain");
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    if (title != null && !title.isEmpty()) {
                        send.putExtra(Intent.EXTRA_SUBJECT, title);
                    }
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(send, chooserTitle));
                } catch (Exception ignored) {
                    share(title, content, "");
                }
            });
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        forwardDeepLink(intent);
    }

    private void forwardDeepLink(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) {
            return;
        }
        Uri data = intent.getData();
        if (data == null || !"https".equals(data.getScheme()) || !"opengameshelf.org".equals(data.getHost())) {
            return;
        }
        setIntent(new Intent(Intent.ACTION_MAIN));
        String quoted = JSONObject.quote(data.toString());
        String js = "window.__ogsPendingUrl=" + quoted
            + ";window.dispatchEvent(new CustomEvent('ogs-open-url',{detail:" + quoted + "}));";
        String jsRetry = "if(window.__ogsPendingUrl){window.dispatchEvent(new CustomEvent('ogs-open-url',{detail:window.__ogsPendingUrl}));}";
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.post(() -> webView.evaluateJavascript(js, null));
            webView.postDelayed(() -> webView.evaluateJavascript(jsRetry, null), 700);
        }
    }
}
