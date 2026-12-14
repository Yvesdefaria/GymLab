package com.gymlab.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.os.Build;
import android.widget.RemoteViews;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

// Render compartido de los widgets de pasos (F84d): resuelve el snapshot guardado
// (con guarda de día) y arma los RemoteViews de ambos tamaños desde un solo lugar.
final class WidgetRender {
    private static final String PREFS = "gymlab_widget";
    private static final String KEY_STEPS = "steps";
    private static final String KEY_GOAL = "goal";
    private static final String KEY_DATE = "date";
    private static final String KEY_UPDATED_AT = "updatedAt";
    private static final String KEY_STRIDE_CM = "strideCm";
    private static final int DEFAULT_GOAL = 10_000;
    // Zancada por defecto, espejo de defaultStrideFromHeight(null) del dominio.
    private static final float DEFAULT_STRIDE_CM = 70f;
    // Override de E2E: solo se lee/escribe con la app debuggable.
    private static final String DEBUG_PREFS = "gymlab_widget_debug";
    private static final String DEBUG_KEY_STEPS = "steps";
    // Colores desde colors.xml (84d.followups e): fuente única con los layouts,
    // sin ARGB duplicado acá. El verde de meta cumplida es `widget_success`.
    // `context.getColor` es API 23+ (lote 29, R3-context-getcolor-api23); el proyecto
    // es minSdk 26 (android/variables.gradle): siempre disponible.
    // Contraparte web: WIDGET_PASSOS_URL en src/data/widgetDeepLinks.ts.
    private static final String PASSOS_URL = "com.gymlab.app://pasos";

    private WidgetRender() {}

    // Gate de debug (84d.followups d): sin BuildConfig (AGP 8 no lo genera por
    // default), el flag real del build alcanza para el refresco manual.
    static boolean isDebuggable(Context context) {
        return (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    // Contrato del refresco manual (lote 29 R3-debug-refresh-contract): en release el
    // broadcast se ignora; en debug redibuja. Decisión pura, testeada en JVM (WidgetRenderTest).
    static boolean shouldHandleManualRefresh(boolean debuggable, String action) {
        return debuggable && StepsWidgetProvider.ACTION_REFRESH.equals(action);
    }

    // Clamp de pasos (84d.followups e): los negativos no existen en pantalla. Puro y
    // testeado en JVM (WidgetRenderTest); el wiring de prefs sigue validado en emulador.
    static int clampSteps(int steps) {
        return Math.max(0, steps);
    }

    // El refresco nativo de fondo solo persiste un día con actividad: un 0 de Health
    // Connect no debe pisar un registro manual positivo que ya muestra el widget.
    static boolean shouldPersistNativeSteps(int steps) {
        return steps > 0;
    }

    // Hook SOLO debug para la E2E del worker (el emulador no tiene fuente de pasos
    // en Health Connect). En release la acción se ignora.
    static boolean shouldHandleDebugSync(boolean debuggable, String action) {
        return debuggable && StepsWidgetProvider.ACTION_DEBUG_SYNC.equals(action);
    }

    // Override de pasos SOLO debug (E2E del worker en emulador). Persiste en prefs
    // aparte; el worker lo lee antes de consultar Health Connect.
    static Integer debugStepsOverride(Context context) {
        if (!isDebuggable(context)) return null;
        SharedPreferences prefs = context.getSharedPreferences(DEBUG_PREFS, Context.MODE_PRIVATE);
        return prefs.contains(DEBUG_KEY_STEPS) ? prefs.getInt(DEBUG_KEY_STEPS, 0) : null;
    }

    static void setDebugStepsOverride(Context context, int steps) {
        context.getSharedPreferences(DEBUG_PREFS, Context.MODE_PRIVATE).edit()
            .putInt(DEBUG_KEY_STEPS, Math.max(0, steps))
            .apply();
    }

    static void clearDebugStepsOverride(Context context) {
        context.getSharedPreferences(DEBUG_PREFS, Context.MODE_PRIVATE).edit()
            .remove(DEBUG_KEY_STEPS)
            .apply();
    }

    // Fecha local del snapshot en el mismo formato que la web (YYYY-MM-DD), con
    // inyección de Date para poder fijarla en JVM.
    static String localDateOf(Date date) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(date);
    }

    static String todayLocalDate() {
        return localDateOf(new Date());
    }

    // Refresco nativo: actualiza pasos y fecha sin tocar la meta ni la zancada que
    // empujó la app. Kcal y km se derivan al pintar, así que también se actualizan.
    static void saveSteps(Context context, int steps, String date) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        int goal = prefs.getInt(KEY_GOAL, DEFAULT_GOAL);
        float stride = prefs.getFloat(KEY_STRIDE_CM, DEFAULT_STRIDE_CM);
        saveSnapshot(context, clampSteps(steps), goal > 0 ? goal : DEFAULT_GOAL, date, stride);
    }

    // Único punto de escritura del snapshot (lo llama el plugin; los providers solo leen).
    static void saveSnapshot(Context context, int steps, int goal, String date, float strideCm) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putInt(KEY_STEPS, steps)
            .putInt(KEY_GOAL, goal)
            .putString(KEY_DATE, date)
            .putFloat(KEY_STRIDE_CM, strideCm > 0 ? strideCm : DEFAULT_STRIDE_CM)
            .putLong(KEY_UPDATED_AT, System.currentTimeMillis())
            .apply();
    }

    // Redibuja ambos widgets desde el snapshot guardado (push del plugin y refresco manual).
    static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        manager.updateAppWidget(new ComponentName(context, StepsWidgetProvider.class), buildBigViews(context));
        manager.updateAppWidget(new ComponentName(context, StepsMiniWidgetProvider.class), buildMiniViews(context));
    }

    static RemoteViews buildBigViews(Context context) {
        Resolved r = resolve(context);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_steps);
        int color = r.met ? context.getColor(R.color.widget_success) : context.getColor(R.color.widget_accent);
        views.setTextViewText(R.id.widget_steps, formatNumber(r.steps));
        views.setTextViewText(R.id.widget_pct, String.format(Locale.US, "%d%%", r.displayPct));
        views.setTextViewText(R.id.widget_kcal, formatNumber(r.calories));
        views.setTextViewText(R.id.widget_km, formatKm(r.distanceKm));
        views.setTextColor(R.id.widget_pct, color);
        views.setProgressBar(R.id.widget_progress, 100, r.fillPct, false);
        // RemoteViews solo puede transportar tints de forma reflexiva desde API 31 (setColorStateList).
        // En APIs anteriores la barra conserva el tint estático del layout (gold).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            views.setColorStateList(R.id.widget_progress, "setProgressTintList", ColorStateList.valueOf(color));
            views.setColorStateList(R.id.widget_progress, "setProgressBackgroundTintList", ColorStateList.valueOf(context.getColor(R.color.widget_track)));
        }
        views.setOnClickPendingIntent(R.id.widget_root, openAppIntent(context));
        return views;
    }

    static RemoteViews buildMiniViews(Context context) {
        Resolved r = resolve(context);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_steps_mini);
        views.setTextViewText(R.id.widget_mini_steps, formatNumber(r.steps));
        views.setTextColor(R.id.widget_mini_steps, r.met ? context.getColor(R.color.widget_success) : context.getColor(R.color.widget_text));
        views.setOnClickPendingIntent(R.id.widget_mini_root, openAppIntent(context));
        return views;
    }

    // F135.1: valores actuales del widget (mismas reglas de día/clamp) para la
    // notificación del servicio en vivo.
    static Resolved currentValues(Context context) {
        return resolve(context);
    }

    // Lee el snapshot y delega las reglas puras (lote 32: resolveValues, JVM-testeable).
    private static Resolved resolve(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean fresh = todayLocalDate().equals(prefs.getString(KEY_DATE, null));
        float stride = prefs.getFloat(KEY_STRIDE_CM, DEFAULT_STRIDE_CM);
        return resolveValues(fresh, prefs.getInt(KEY_STEPS, 0), prefs.getInt(KEY_GOAL, DEFAULT_GOAL), stride);
    }

    // Reglas del spec sobre valores crudos (fecha vieja → 0; pasos negativos → 0,
    // 84d.followups e; meta inválida → default; zancada inválida → default). Puro y
    // testeado en JVM: el wiring del clamp en la rama fresca deja de ser invisible
    // para el suite (lote 32).
    static Resolved resolveValues(boolean fresh, int stepsRaw, int goalRaw) {
        return resolveValues(fresh, stepsRaw, goalRaw, DEFAULT_STRIDE_CM);
    }

    static Resolved resolveValues(boolean fresh, int stepsRaw, int goalRaw, float strideRaw) {
        int steps = fresh ? clampSteps(stepsRaw) : 0;
        int goal = goalRaw <= 0 ? DEFAULT_GOAL : goalRaw;
        float stride = strideRaw > 0 ? strideRaw : DEFAULT_STRIDE_CM;
        return new Resolved(steps, goal, stride);
    }

    // Kcal aproximadas: 0.04 por paso, misma fórmula de calculateCalories() en el dominio.
    static int caloriesForSteps(int steps) {
        return Math.round(steps * 0.04f);
    }

    // Km desde pasos y zancada (cm), misma fórmula de calculateDistance() en el dominio.
    static float distanceKmForSteps(int steps, float strideCm) {
        float stride = strideCm > 0 ? strideCm : DEFAULT_STRIDE_CM;
        return steps * stride / 100f / 1000f;
    }

    // Formato inglés para el copy del widget (decisión de producto), sin importar el locale del device.
    private static String formatNumber(int value) {
        return String.format(Locale.US, "%,d", value);
    }

    // Km con un decimal (5.1), sin agrupar: el 2×2 no tiene ancho para miles.
    private static String formatKm(float km) {
        return String.format(Locale.US, "%.1f", km);
    }

    // Tap → abrir la app en /pasos (el scheme ya está declarado en strings.xml y el manifest).
    static PendingIntent openAppIntent(Context context) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse(PASSOS_URL));
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
            context, 0, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    // Valores ya resueltos para pintar: tope 100% en la barra, % real, verde si steps >= goal,
    // y kcal/km derivadas de pasos + zancada.
    static final class Resolved {
        final int steps;
        final int goal;
        final int fillPct;
        final int displayPct;
        final boolean met;
        final int calories;
        final float distanceKm;

        Resolved(int steps, int goal, float strideCm) {
            this.steps = steps;
            this.goal = goal;
            this.met = steps >= goal;
            this.fillPct = Math.min(100, Math.round(steps * 100f / goal));
            this.displayPct = Math.round(steps * 100f / goal);
            this.calories = caloriesForSteps(steps);
            this.distanceKm = distanceKmForSteps(steps, strideCm);
        }
    }
}
