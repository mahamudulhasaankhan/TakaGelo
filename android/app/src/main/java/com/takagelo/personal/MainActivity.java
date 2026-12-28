package com.takagelo.personal;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginHandle;
import com.takagelo.personal.plugins.AppUpdatePlugin;
import com.takagelo.personal.plugins.DeviceLockPlugin;
import com.takagelo.personal.widgets.TakaGeloWidgetProvider;
import ee.forgr.capacitor.social.login.GoogleProvider;
import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;
import ee.forgr.capacitor.social.login.SocialLoginPlugin;

public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdatePlugin.class);
        registerPlugin(DeviceLockPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        dispatchQuickAction(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        dispatchQuickAction(intent);
    }

    private void dispatchQuickAction(Intent intent) {
        if (intent == null) {
            return;
        }
        String action = intent.getStringExtra(TakaGeloWidgetProvider.EXTRA_QUICK_ACTION);
        if (action == null || action.isEmpty()) {
            return;
        }
        intent.removeExtra(TakaGeloWidgetProvider.EXTRA_QUICK_ACTION);
        String safeAction;
        if (TakaGeloWidgetProvider.QUICK_ACTION_EXPENSE.equals(action)
                || TakaGeloWidgetProvider.QUICK_ACTION_VOICE.equals(action)
                || TakaGeloWidgetProvider.QUICK_ACTION_SPLIT.equals(action)) {
            safeAction = action;
        } else {
            return;
        }
        String js = "window.__takageloPendingQuickAction='" + safeAction + "';"
                + "window.dispatchEvent(new CustomEvent('takagelo:quickAction',{detail:'" + safeAction + "'}));";
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript(js, null));
        }
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode >= GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MIN && requestCode < GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MAX) {
            PluginHandle pluginHandle = getBridge().getPlugin("SocialLogin");
            if (pluginHandle == null) {
                return;
            }
            Plugin plugin = pluginHandle.getInstance();
            if (!(plugin instanceof SocialLoginPlugin)) {
                return;
            }
            ((SocialLoginPlugin) plugin).handleGoogleLoginIntent(requestCode, data);
        }
    }

    @Override
    public void IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {
        // Required by @capgo/capacitor-social-login to allow custom Google scopes (e.g. drive.file).
    }
}
