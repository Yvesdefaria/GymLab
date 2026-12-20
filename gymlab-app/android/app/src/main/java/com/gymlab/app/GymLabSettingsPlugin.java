package com.gymlab.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Puente JS → Ajustes del sistema: con el permiso de notificaciones denegado la app
// ya no puede volver a pedirlo; el usuario tiene que rehabilitarlo en Ajustes.
@CapacitorPlugin(name = "GymLabSettings")
public class GymLabSettingsPlugin extends Plugin {
    private static final String TAG = "GymLabSettings";
    static final String FIELD_ENABLED = "enabled";
    static final String FIELD_MANUFACTURER = "manufacturer";
    static final String FIELD_OPENED = "opened";
    static final String FIELD_IGNORING = "ignoring";

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception first) {
            Log.w(TAG, "notification settings unavailable, falling back to app details", first);
            try {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                fallback.setData(Uri.parse("package:" + getContext().getPackageName()));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
                call.resolve();
            } catch (Exception second) {
                Log.e(TAG, "could not open system settings", second);
                call.reject("Could not open system settings");
            }
        }
    }

    // F135.5: fabricante del teléfono, para mostrar el aviso de batería solo donde el
    // OEM mata servicios en segundo plano (Realme/OPPO/Xiaomi). Nunca lanza.
    @PluginMethod
    public void getManufacturer(PluginCall call) {
        JSObject result = new JSObject();
        result.put(FIELD_MANUFACTURER, Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
        call.resolve(result);
    }

    // F135.5: las opciones de batería de los OEM viven en la página de detalles de la
    // app; si el intent no existe, cae a los ajustes del sistema. Siempre resuelve { opened }.
    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        JSObject result = new JSObject();
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            result.put(FIELD_OPENED, true);
        } catch (Exception first) {
            Log.w(TAG, "app details unavailable, falling back to system settings", first);
            try {
                Intent fallback = new Intent(Settings.ACTION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
                result.put(FIELD_OPENED, true);
            } catch (Exception second) {
                Log.e(TAG, "could not open battery settings", second);
                result.put(FIELD_OPENED, false);
            }
        }
        call.resolve(result);
    }

    // Cierre pre-push T9 (S9): solo consulta si la app ya está exenta de la optimización
    // de batería; nunca pide la exención ni declara REQUEST_IGNORE_BATTERY_OPTIMIZATIONS.
    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        JSObject result = new JSObject();
        try {
            PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            if (power != null) {
                result.put(FIELD_IGNORING, power.isIgnoringBatteryOptimizations(getContext().getPackageName()));
            }
        } catch (Exception error) {
            Log.w(TAG, "could not read battery optimization exemption", error);
        }
        call.resolve(result);
    }

    // F128: el JS deja acá el gate de telemetría ya resuelto (producción + claves +
    // consentimiento). NativeTelemetry lo persiste y aplica init/close en el acto.
    @PluginMethod
    public void setTelemetryConsent(PluginCall call) {
        Boolean enabled = call.getBoolean(FIELD_ENABLED, false);
        NativeTelemetry.setConsent(getContext(), Boolean.TRUE.equals(enabled));
        call.resolve();
    }
}
