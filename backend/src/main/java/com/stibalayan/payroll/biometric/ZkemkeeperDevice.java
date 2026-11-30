package com.stibalayan.payroll.biometric;

import com.jacob.activeX.ActiveXComponent;
import com.jacob.com.ComFailException;
import com.jacob.com.ComThread;
import com.jacob.com.Dispatch;
import com.jacob.com.Variant;
import com.stibalayan.payroll.common.ApiException;
import java.time.DateTimeException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Talks to the ZKTeco K40 through the ZKTeco Standalone SDK's COM object
 * (zkemkeeper.ZKEM) using JACOB, as described in the paper's Technical
 * Background.
 *
 * Requirements on the machine running the backend (Windows only):
 *   1. ZKTeco Standalone SDK installed, zkemkeeper.dll registered (regsvr32).
 *   2. jacob-1.21-x64.dll (or -x86) in backend/lib/, matching the JVM and SDK bitness.
 *
 * Uses the SSR_* log functions, which K40 firmware supports. Older
 * black-and-white firmware may need GetGeneralLogData instead.
 */
@Component
public class ZkemkeeperDevice implements BiometricDevice {

    private static final String PROG_ID = "zkemkeeper.ZKEM.1";

    // ZKTeco SDK GetLastError code meaning "no data", i.e. the log is empty.
    private static final int ERR_NO_DATA = 0;

    // GetDeviceStatus item 6: number of attendance records stored on the device.
    private static final int STATUS_ATTENDANCE_RECORDS = 6;

    private static final Logger log = LoggerFactory.getLogger(ZkemkeeperDevice.class);

    @Override
    public Session open(DeviceProperties device) {
        try {
            ComThread.InitSTA();
        } catch (UnsatisfiedLinkError | NoClassDefFoundError e) {
            throw unavailable("JACOB is not set up on the server (jacob DLL not found in backend/lib). See backend/README.md.");
        }

        try {
            ActiveXComponent zk;
            try {
                zk = new ActiveXComponent(PROG_ID);
            } catch (ComFailException e) {
                throw unavailable("The ZKTeco SDK (zkemkeeper.dll) is not installed or registered on the server. See backend/README.md.");
            }

            if (device.commKey() != 0) {
                Dispatch.call(zk, "SetCommPassword", device.commKey());
            }

            boolean connected = Dispatch.call(zk, "Connect_Net", device.ip(), device.port()).getBoolean();
            if (!connected) {
                throw unavailable("Could not reach the biometric device at " + device.ip() + ":" + device.port()
                        + ". Check that it is powered on, on the same network, and that device.ip and"
                        + " device.comm-key in application.properties are correct.");
            }
            // The K40 needs a brief moment after Connect_Net before it reliably
            // accepts further commands; reading the log immediately is a common
            // cause of a spurious failure right after a successful connect.
            settle();
            return new ZkSession(zk, device.machineNumber());
        } catch (ComFailException e) {
            ComThread.Release();
            throw unavailable("The biometric device reported an error: " + e.getMessage());
        } catch (RuntimeException e) {
            ComThread.Release();
            throw e;
        }
    }

    private static final class ZkSession implements Session {

        private final ActiveXComponent zk;
        private final int machineNumber;
        private boolean closed;

        ZkSession(ActiveXComponent zk, int machineNumber) {
            this.zk = zk;
            this.machineNumber = machineNumber;
        }

        @Override
        public int recordCount() {
            try {
                // Called every couple of seconds by the live-sync loop, so a single
                // transient COM hiccup here used to tear the whole connection down
                // and make the UI flicker between "live" and "offline" — it's a
                // cheap call, so retrying it several times costs little and smooths
                // over brief blips without reconnecting.
                for (int attempt = 1; attempt <= STATUS_ATTEMPTS; attempt++) {
                    Variant count = new Variant(0, true);
                    boolean ok = Dispatch.callN(zk, "GetDeviceStatus", new Object[] {
                            machineNumber, STATUS_ATTENDANCE_RECORDS, count}).getBoolean();
                    if (ok) {
                        return count.getIntRef();
                    }
                    if (attempt < STATUS_ATTEMPTS) {
                        settle();
                    }
                }
                throw unavailable("Lost the connection to the biometric device — " + errorHint());
            } catch (ComFailException e) {
                throw unavailable("The biometric device reported an error: " + e.getMessage());
            }
        }

        @Override
        public <T> T readAndClear(Function<List<AttendanceLog>, T> recorder) {
            try {
                // Lock the keypad/scanner while reading so the log doesn't change underneath us.
                Dispatch.call(zk, "EnableDevice", machineNumber, false);
                try {
                    List<AttendanceLog> logs = readLogs(zk, machineNumber);
                    T result = recorder.apply(logs);
                    // Only clear once the caller's recorder returned normally, i.e. these
                    // punches are durably saved — the device stays locked out until the
                    // enable below, so nothing scanned in between can be lost by this.
                    // The device accumulates its whole history otherwise, so every future
                    // read — including every live-sync poll — gets slower forever; clearing
                    // keeps each read down to just what's new since last time.
                    try {
                        Dispatch.call(zk, "ClearGLog", machineNumber);
                    } catch (ComFailException e) {
                        log.warn("Could not clear the biometric device's log after recording it "
                                + "(safe to ignore — the next sync will just re-read these same punches): {}",
                                e.getMessage());
                    }
                    return result;
                } finally {
                    Dispatch.call(zk, "EnableDevice", machineNumber, true);
                }
            } catch (ComFailException e) {
                throw unavailable("The biometric device reported an error: " + e.getMessage());
            }
        }

        @Override
        public void close() {
            if (closed) {
                return;
            }
            closed = true;
            try {
                Dispatch.call(zk, "Disconnect");
            } catch (ComFailException e) {
                // Already gone (device switched off or left the network).
            } finally {
                ComThread.Release();
            }
        }
    }

    // GetDeviceStatus is a cheap, single-value call — several retries cost little.
    private static final int STATUS_ATTEMPTS = 6;

    // ReadGeneralLogData, by contrast, appears to transfer the device's whole
    // history in one go internally before returning, so a failed attempt can
    // itself take a long time (observed ~2.5 minutes across 6 tries on a weak
    // link). Retrying it several times back-to-back against the same already-
    // struggling connection mostly just multiplies that wasted time; failing
    // fast and letting the live-sync loop reconnect and try again (every 10s,
    // indefinitely) gets more independent attempts in over the same stretch.
    private static final int LOG_READ_ATTEMPTS = 2;

    private static void settle() {
        try {
            Thread.sleep(1000);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static List<AttendanceLog> readLogs(ActiveXComponent zk, int machineNumber) {
        int lastErrorCode = 0;
        for (int attempt = 1; attempt <= LOG_READ_ATTEMPTS; attempt++) {
            if (Dispatch.call(zk, "ReadGeneralLogData", machineNumber).getBoolean()) {
                lastErrorCode = -1; // signals success to the check below
                break;
            }
            Variant errorCode = new Variant(0, true);
            Dispatch.call(zk, "GetLastError", errorCode);
            lastErrorCode = errorCode.getIntRef();
            if (lastErrorCode == ERR_NO_DATA) {
                return List.of();
            }
            if (attempt < LOG_READ_ATTEMPTS) {
                settle();
            }
        }
        if (lastErrorCode != -1) {
            throw unavailable("Connected to the device, but reading the attendance log failed after "
                    + LOG_READ_ATTEMPTS + " attempts (error code " + lastErrorCode + ") — " + errorHint());
        }

        // Output parameters are passed by reference and filled in on each call.
        Variant enrollNumber = new Variant("", true);
        Variant verifyMode = new Variant(0, true);
        Variant inOutMode = new Variant(0, true);
        Variant year = new Variant(0, true);
        Variant month = new Variant(0, true);
        Variant day = new Variant(0, true);
        Variant hour = new Variant(0, true);
        Variant minute = new Variant(0, true);
        Variant second = new Variant(0, true);
        Variant workCode = new Variant(0, true);

        List<AttendanceLog> logs = new ArrayList<>();
        while (Dispatch.callN(zk, "SSR_GetGeneralLogData", new Object[] {
                machineNumber, enrollNumber, verifyMode, inOutMode,
                year, month, day, hour, minute, second, workCode}).getBoolean()) {
            try {
                logs.add(new AttendanceLog(
                        enrollNumber.getStringRef().trim(),
                        LocalDateTime.of(year.getIntRef(), month.getIntRef(), day.getIntRef(),
                                hour.getIntRef(), minute.getIntRef(), second.getIntRef())));
            } catch (DateTimeException e) {
                logs.add(new AttendanceLog(enrollNumber.getStringRef().trim(), null)); // counted as invalid
            }
        }
        return logs;
    }

    /**
     * ZKTeco's SDK manuals document a handful of these (-8 receive timeout, -307
     * connection timeout, -201 device busy); most others, including the -1500
     * seen often on a weak Wi-Fi link to this K40, aren't documented anywhere
     * findable. Either way, every failure here has behaved like a communication
     * timeout rather than a problem with the attendance data itself, so that's
     * the one hint given regardless of the exact code.
     */
    private static String errorHint() {
        return "likely a weak or interrupted network connection to the scanner, not a data problem.";
    }

    private static ApiException unavailable(String message) {
        return new ApiException(HttpStatus.BAD_GATEWAY, message);
    }
}
