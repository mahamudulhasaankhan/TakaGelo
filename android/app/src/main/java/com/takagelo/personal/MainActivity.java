package com.takagelo.personal;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.takagelo.personal.plugins.AppUpdatePlugin;
import com.takagelo.personal.plugins.DeviceLockPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdatePlugin.class);
        registerPlugin(DeviceLockPlugin.class);
        super.onCreate(savedInstanceState);

        // Block screenshots and screen recording on the lock screen and app
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);

        EdgeToEdge.enable(this);
    }
}
