package com.stibalayan.payroll.biometric;

import java.util.List;
import java.util.function.Function;

/** Reads attendance punches from a fingerprint scanner. */
public interface BiometricDevice {

    /**
     * Opens a connection that stays open until closed (used by
     * BiometricLiveSync). Use it only from the thread that opened it.
     *
     * @throws com.stibalayan.payroll.common.ApiException if the device or its
     *         SDK can't be reached
     */
    Session open(DeviceProperties device);

    /** An open connection to the scanner. Methods throw ApiException when the connection is lost. */
    interface Session extends AutoCloseable {

        /** How many attendance punches the device has stored; changes when someone scans. */
        int recordCount();

        /**
         * Reads every punch while the scanner is locked out, hands them to
         * {@code recorder} to save, and only once that returns without throwing
         * clears the device's log — so a punch can never be wiped before it's
         * durably saved, and the scanner can't log a new one in between.
         */
        <T> T readAndClear(Function<List<AttendanceLog>, T> recorder);

        @Override
        void close();
    }
}
