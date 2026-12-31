package org.opengameshelf.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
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
        forwardDeepLink(getIntent());
    }

    private class OgsNativeBridge {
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
