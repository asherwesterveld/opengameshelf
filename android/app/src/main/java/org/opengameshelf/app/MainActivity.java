package org.opengameshelf.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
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
