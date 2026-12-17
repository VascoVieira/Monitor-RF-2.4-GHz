package pt.rfmonitor.esp32;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import androidx.core.location.LocationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "WifiScanner",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION }),
        @Permission(alias = "nearbyWifi", strings = { "android.permission.NEARBY_WIFI_DEVICES" })
    }
)
public class WifiScannerPlugin extends Plugin {

    @PluginMethod
    public void scanNetworks(PluginCall call) {
        if (!hasScanPermissions()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                requestPermissionForAliases(
                    new String[] { "location", "nearbyWifi" },
                    call,
                    "permissionsCallback"
                );
            } else {
                requestPermissionForAlias("location", call, "permissionsCallback");
            }
            return;
        }

        performReadOnlyScan(call);
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        if (!hasScanPermissions()) {
            JSObject res = new JSObject();
            res.put("supported", true);
            res.put("permissionDenied", true);
            res.put("locationDisabled", false);
            res.put("scanThrottled", false);
            res.put("scannedAtMs", System.currentTimeMillis());
            res.put("networks", new JSArray());
            call.resolve(res);
            return;
        }

        performReadOnlyScan(call);
    }

    private boolean hasScanPermissions() {
        Context ctx = getContext();
        boolean hasFineLocation =
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED;

        if (!hasFineLocation) {
            return false;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return (
                ContextCompat.checkSelfPermission(ctx, "android.permission.NEARBY_WIFI_DEVICES") ==
                PackageManager.PERMISSION_GRANTED
            );
        }

        return true;
    }

    private boolean isLocationServiceEnabled(Context ctx) {
        LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) {
            return true;
        }
        return LocationManagerCompat.isLocationEnabled(lm);
    }

    @SuppressWarnings("deprecation")
    private void performReadOnlyScan(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        WifiManager wifiManager = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);

        if (wifiManager == null) {
            JSObject res = new JSObject();
            res.put("supported", false);
            res.put("errorMessage", "Serviço Wi-Fi indisponível neste dispositivo.");
            res.put("scannedAtMs", System.currentTimeMillis());
            res.put("networks", new JSArray());
            call.resolve(res);
            return;
        }

        boolean locationEnabled = isLocationServiceEnabled(ctx);
        if (!wifiManager.isWifiEnabled()) {
            JSObject res = new JSObject();
            res.put("supported", true);
            res.put("permissionDenied", false);
            res.put("locationDisabled", !locationEnabled);
            res.put("wifiDisabled", true);
            res.put("scanThrottled", false);
            res.put("scannedAtMs", System.currentTimeMillis());
            res.put("networks", new JSArray());
            call.resolve(res);
            return;
        }

        final AtomicBoolean finished = new AtomicBoolean(false);
        final Handler mainHandler = new Handler(Looper.getMainLooper());
        final BroadcastReceiver[] receiverHolder = new BroadcastReceiver[1];

        Runnable finishAndResolve = () -> {
            if (!finished.compareAndSet(false, true)) {
                return;
            }
            if (receiverHolder[0] != null) {
                try {
                    ctx.unregisterReceiver(receiverHolder[0]);
                } catch (Exception ignored) {}
                receiverHolder[0] = null;
            }
            resolveCurrentScanResults(call, wifiManager, locationEnabled, false);
        };

        BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (WifiManager.SCAN_RESULTS_AVAILABLE_ACTION.equals(intent.getAction())) {
                    mainHandler.removeCallbacks(finishAndResolve);
                    finishAndResolve.run();
                }
            }
        };
        receiverHolder[0] = receiver;

        try {
            IntentFilter filter = new IntentFilter(WifiManager.SCAN_RESULTS_AVAILABLE_ACTION);
            ContextCompat.registerReceiver(ctx, receiver, filter, ContextCompat.RECEIVER_EXPORTED);
        } catch (Exception ignored) {
            receiverHolder[0] = null;
        }

        boolean scanStarted = false;
        try {
            scanStarted = wifiManager.startScan();
        } catch (Exception ignored) {
            scanStarted = false;
        }

        if (!scanStarted) {
            // Android throttled active scan — immediately read latest OS scan cache
            if (finished.compareAndSet(false, true)) {
                if (receiverHolder[0] != null) {
                    try {
                        ctx.unregisterReceiver(receiverHolder[0]);
                    } catch (Exception ignored) {}
                    receiverHolder[0] = null;
                }
                resolveCurrentScanResults(call, wifiManager, locationEnabled, true);
            }
            return;
        }

        // Wait up to 3.2 s for fresh scan completion broadcast before reading cache
        mainHandler.postDelayed(finishAndResolve, 3200);
    }

    @SuppressWarnings("deprecation")
    private void resolveCurrentScanResults(
        PluginCall call,
        WifiManager wifiManager,
        boolean locationEnabled,
        boolean scanThrottled
    ) {
        String connectedBssid = null;
        try {
            WifiInfo info = wifiManager.getConnectionInfo();
            if (info != null && info.getBSSID() != null) {
                connectedBssid = info.getBSSID();
            }
        } catch (Exception ignored) {}

        List<ScanResult> rawResults;
        try {
            rawResults = wifiManager.getScanResults();
        } catch (SecurityException se) {
            JSObject denied = new JSObject();
            denied.put("supported", true);
            denied.put("permissionDenied", true);
            denied.put("locationDisabled", !locationEnabled);
            denied.put("scanThrottled", scanThrottled);
            denied.put("scannedAtMs", System.currentTimeMillis());
            denied.put("networks", new JSArray());
            call.resolve(denied);
            return;
        }

        List<ScanResult> sorted = new ArrayList<>();
        if (rawResults != null) {
            sorted.addAll(rawResults);
        }
        Collections.sort(sorted, (a, b) -> Integer.compare(b.level, a.level));

        JSArray networks = new JSArray();
        for (ScanResult sr : sorted) {
            if (sr == null) continue;
            String rawSsid = sr.SSID != null ? sr.SSID.trim() : "";
            boolean hidden = rawSsid.isEmpty();
            String bssid = sr.BSSID != null ? sr.BSSID : "";
            int freq = sr.frequency;
            Integer channel = frequencyToChannel(freq);
            String band = frequencyToBand(freq);
            Integer bandwidthMhz = channelWidthToMhz(sr.channelWidth);
            boolean isConnected =
                connectedBssid != null && !bssid.isEmpty() && connectedBssid.equalsIgnoreCase(bssid);

            JSObject item = new JSObject();
            item.put("ssid", hidden ? "(Rede oculta)" : rawSsid);
            item.put("hidden", hidden);
            item.put("bssid", bssid);
            item.put("frequencyMhz", freq);
            if (channel != null) {
                item.put("channel", channel);
            } else {
                item.put("channel", JSObject.NULL);
            }
            item.put("band", band);
            item.put("rssiDbm", sr.level);
            if (bandwidthMhz != null) {
                item.put("bandwidthMhz", bandwidthMhz);
            } else {
                item.put("bandwidthMhz", JSObject.NULL);
            }
            item.put("isConnected", isConnected);
            networks.put(item);
        }

        JSObject res = new JSObject();
        res.put("supported", true);
        res.put("permissionDenied", false);
        res.put("locationDisabled", !locationEnabled);
        res.put("wifiDisabled", false);
        res.put("scanThrottled", scanThrottled);
        res.put("scannedAtMs", System.currentTimeMillis());
        res.put("networks", networks);
        call.resolve(res);
    }

    private static Integer frequencyToChannel(int freqMhz) {
        if (freqMhz == 2484) return 14;
        if (freqMhz >= 2412 && freqMhz <= 2472) {
            return (freqMhz - 2407) / 5;
        }
        if (freqMhz >= 5005 && freqMhz <= 5895) {
            return (freqMhz - 5000) / 5;
        }
        if (freqMhz == 5935) return 2;
        if (freqMhz >= 5955 && freqMhz <= 7115) {
            return (freqMhz - 5950) / 5;
        }
        return null;
    }

    private static String frequencyToBand(int freqMhz) {
        if (freqMhz >= 2400 && freqMhz <= 2500) return "2.4 GHz";
        if (freqMhz >= 4900 && freqMhz <= 5900) return "5 GHz";
        if (freqMhz >= 5925 && freqMhz <= 7125) return "6 GHz";
        return "Outra";
    }

    private static Integer channelWidthToMhz(int widthCode) {
        switch (widthCode) {
            case ScanResult.CHANNEL_WIDTH_20MHZ:
                return 20;
            case ScanResult.CHANNEL_WIDTH_40MHZ:
                return 40;
            case ScanResult.CHANNEL_WIDTH_80MHZ:
                return 80;
            case ScanResult.CHANNEL_WIDTH_160MHZ:
            case ScanResult.CHANNEL_WIDTH_80MHZ_PLUS_MHZ:
                return 160;
            case 5: // ScanResult.CHANNEL_WIDTH_320MHZ (API 33+)
                return 320;
            default:
                return null;
        }
    }
}
