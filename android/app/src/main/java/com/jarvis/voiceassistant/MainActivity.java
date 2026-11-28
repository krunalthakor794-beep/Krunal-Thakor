package com.jarvis.voiceassistant;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.net.URISyntaxException;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (this.bridge != null) {
            this.bridge.setWebViewClient(
                new BridgeWebViewClient(this.bridge) {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        Uri url = request.getUrl();
                        if (url != null && "intent".equalsIgnoreCase(url.getScheme())) {
                            return handleAndroidIntentUri(url.toString());
                        }
                        return super.shouldOverrideUrlLoading(view, request);
                    }
                }
            );
        }
    }

    private boolean handleAndroidIntentUri(String rawUri) {
        try {
            Intent intent = Intent.parseUri(rawUri, Intent.URI_INTENT_SCHEME);
            if (intent == null) {
                return false;
            }
            if (intent.resolveActivity(getPackageManager()) != null) {
                startActivity(intent);
                return true;
            }
            String fallbackUrl = intent.getStringExtra("browser_fallback_url");
            if (fallbackUrl != null && !fallbackUrl.isEmpty()) {
                Intent fallbackIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl));
                startActivity(fallbackIntent);
                return true;
            }
            String targetPackage = intent.getPackage();
            if (targetPackage != null && !targetPackage.isEmpty()) {
                Intent marketIntent = new Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("market://details?id=" + targetPackage)
                );
                startActivity(marketIntent);
                return true;
            }
        } catch (URISyntaxException | ActivityNotFoundException ignored) {
            // Fall through cleanly if no activity or fallback handles the intent
        }
        return true;
    }
}
