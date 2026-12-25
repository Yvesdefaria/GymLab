package com.gymlab.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Puente JS → nativo (F84d): recibe el snapshot y redibuja ambos widgets al instante.
@CapacitorPlugin(name = "GymLabWidget")
public class GymLabWidgetPlugin extends Plugin {
    static final String FIELD_STEPS = "steps";
    static final String FIELD_GOAL = "goal";
    static final String FIELD_DATE = "date";
    static final String FIELD_STRIDE_CM = "strideCm";

    @PluginMethod
    public void update(PluginCall call) {
        Integer steps = PluginArguments.nonNegativeInt(call, FIELD_STEPS);
        Integer goal = PluginArguments.nonNegativeInt(call, FIELD_GOAL);
        String date = call.getString(FIELD_DATE);
        Double strideCm = PluginArguments.nonNegativeDouble(call, FIELD_STRIDE_CM);
        if (steps == null || goal == null || date == null) {
            call.reject("steps, goal and date are required");
            return;
        }
        // strideCm es opcional para no rechazar un snapshot viejo (default 70 en WidgetRender).
        WidgetRender.saveSnapshot(getContext(), steps, goal, date, strideCm == null ? 0f : strideCm.floatValue());
        WidgetRender.refreshAll(getContext());
        call.resolve();
    }
}
