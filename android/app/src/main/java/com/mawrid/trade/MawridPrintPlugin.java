package com.mawrid.trade;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * window.print() does nothing inside an Android WebView. This opens Android's
 * own print screen for the current page, which also offers "Save as PDF".
 */
@CapacitorPlugin(name = "MawridPrint")
public class MawridPrintPlugin extends Plugin {

    @PluginMethod
    public void print(PluginCall call) {
        String clean = String.valueOf(call.getString("name", "MAWRID"))
                .replaceAll("[\\\\/:*?\"<>|]", "-").trim();
        final String name = clean.isEmpty() ? "MAWRID" : clean;
        getActivity().runOnUiThread(() -> {
            try {
                WebView webView = getBridge().getWebView();
                PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                if (pm == null || webView == null) {
                    call.reject("print-unavailable");
                    return;
                }
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(name);
                PrintAttributes attrs = new PrintAttributes.Builder()
                        .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                        .build();
                pm.print(name, adapter, attrs);
                call.resolve();
            } catch (Exception e) {
                call.reject("print-failed", e);
            }
        });
    }
}
