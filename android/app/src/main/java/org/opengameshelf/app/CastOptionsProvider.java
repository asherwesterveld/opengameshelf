package org.opengameshelf.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.google.android.gms.cast.CastMediaControlIntent;
import com.google.android.gms.cast.framework.CastOptions;
import com.google.android.gms.cast.framework.OptionsProvider;
import com.google.android.gms.cast.framework.SessionProvider;
import java.util.List;

public class CastOptionsProvider implements OptionsProvider {
    static final String PREFS_NAME = "ogs_cast";
    static final String KEY_APP_ID = "cast_app_id";

    @Override
    public CastOptions getCastOptions(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String saved = prefs.getString(KEY_APP_ID, "");
        String appId = (saved != null && !saved.trim().isEmpty())
            ? saved.trim()
            : CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID;
        return new CastOptions.Builder()
            .setReceiverApplicationId(appId)
            .build();
    }

    @Override
    public List<SessionProvider> getAdditionalSessionProviders(Context context) {
        return null;
    }
}
