package com.stibalayan.payroll.biometric;

import com.stibalayan.payroll.settings.SettingsService;
import com.stibalayan.payroll.audit.AuditService;
import com.stibalayan.payroll.common.ApiException;
import com.stibalayan.payroll.device.Device;
import com.stibalayan.payroll.device.DeviceRepository;
import com.stibalayan.payroll.dtr.DailyTimeRecord;
import com.stibalayan.payroll.dtr.DailyTimeRecordRepository;
import com.stibalayan.payroll.employee.AdminStaffRepository;
import com.stibalayan.payroll.employee.FacultyStaffRepository;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Pulls punches from the scanner and turns them into daily_time_record rows.
 *
 * Per employee per day: the earliest punch is time-in, the latest later
 * punch is time-out. Re-syncing the same log is safe — it produces the same
 * rows. Time-in after the standard start plus the grace period is "Late".
 */
@Service
public class BiometricSyncService {

    private final BiometricDevice biometricDevice;
    private final DeviceRepository devices;
    private final FacultyStaffRepository faculty;
    private final AdminStaffRepository admins;
    private final DailyTimeRecordRepository dtr;
    private final TransactionTemplate transaction;
    private final SettingsService settings;
    private final AuditService audit;
    private final AtomicLong changes = new AtomicLong();
    private volatile Instant lastSyncAt;
    private volatile Instant lastDriftWarningAt;

    // A punch timestamped further in the future than this, relative to the
    // server's own clock, can't be a real scan — the device's clock must be
    // wrong. Throttled to at most one Audit Trail entry an hour so a
    // persistently wrong clock doesn't flood it on every sync.
    private static final Duration DRIFT_TOLERANCE = Duration.ofMinutes(5);
    private static final Duration DRIFT_WARNING_THROTTLE = Duration.ofHours(1);

    public BiometricSyncService(BiometricDevice biometricDevice,
                                DeviceRepository devices, FacultyStaffRepository faculty, AdminStaffRepository admins,
                                DailyTimeRecordRepository dtr, TransactionTemplate transaction,
                                SettingsService settings, AuditService audit) {
        this.biometricDevice = biometricDevice;
        this.devices = devices;
        this.faculty = faculty;
        this.admins = admins;
        this.dtr = dtr;
        this.transaction = transaction;
        this.settings = settings;
        this.audit = audit;
    }

    /** Connects to the K40, reads every punch, and records it. Used when live sync is off. */
    public Map<String, Object> sync() {
        try (BiometricDevice.Session session = biometricDevice.open(settings.deviceProperties())) {
            return session.readAndClear(this::record);
        }
    }

    /**
     * Turns punches read from the K40 into DTR rows. Synchronized so two
     * reads never record at once.
     */
    public synchronized Map<String, Object> record(List<AttendanceLog> logs) {
        String ip = settings.deviceProperties().ip();
        Device device = devices.findFirstByIpAddress(ip)
                .orElseThrow(() -> new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,
                        "No row in the device table has ip_address = " + ip
                                + ". Add this scanner on the Biometric Devices page first."));

        Map<String, Object> result = transaction.execute(status -> record(logs, device.getId()));
        lastSyncAt = Instant.now();
        if (!"0".equals(String.valueOf(result.get("inserted")))
                || !"0".equals(String.valueOf(result.get("updated_time_out")))) {
            changes.incrementAndGet();
        }
        Object invalid = result.get("skipped_invalid");
        if (invalid instanceof Integer n && n > 0) {
            // The device's log is cleared right after this, so a dropped punch
            // (bad timestamp or empty device-user-ID) can't be re-read later —
            // this is the only record of it ever having happened.
            audit.log(null, "Biometric Device", "Sync dropped unreadable punch(es)",
                    n + " of " + result.get("total_logs_from_device") + " punches from " + ip + " had no usable timestamp or ID.");
        }
        return result;
    }

    /** Goes up each time a sync adds or changes DTR rows; the DTR page reloads when it does. */
    public long changeCount() {
        return changes.get();
    }

    /** When logs from the device were last read and recorded — a manual sync, or a live-sync change. Null if never. */
    public Instant lastSyncAt() {
        return lastSyncAt;
    }

    private Map<String, Object> record(List<AttendanceLog> logs, Integer deviceId) {
        Map<String, EmployeeRef> employeesByFingerprint = new HashMap<>();
        faculty.findByFingerprintIdIsNotNull().stream()
                .filter(f -> !f.getFingerprintId().isEmpty())
                .forEach(f -> employeesByFingerprint.put(f.getFingerprintId(), new EmployeeRef(true, f.getId())));
        admins.findByFingerprintIdIsNotNull().stream()
                .filter(a -> !a.getFingerprintId().isEmpty())
                .forEach(a -> employeesByFingerprint.put(a.getFingerprintId(), new EmployeeRef(false, a.getId())));

        int inserted = 0;
        int updated = 0;
        int skippedUnmapped = 0;
        int skippedInvalid = 0;

        // Oldest first, so the first punch seen for a day is the real time-in.
        List<AttendanceLog> ordered = logs.stream()
                .filter(log -> log.timestamp() != null && log.enrollNumber() != null && !log.enrollNumber().isEmpty())
                .sorted(Comparator.comparing(AttendanceLog::timestamp))
                .toList();
        skippedInvalid += logs.size() - ordered.size();
        checkClockDrift(ordered);

        for (AttendanceLog log : ordered) {
            EmployeeRef employee = employeesByFingerprint.get(log.enrollNumber());
            if (employee == null) {
                skippedUnmapped++;
                continue;
            }

            LocalDate date = log.timestamp().toLocalDate();
            LocalTime time = log.timestamp().toLocalTime().withNano(0);

            // An early-morning punch can be the time-out of an overnight shift that
            // started the day before, not a new day's time-in — grouping purely by
            // the punch's own calendar date would otherwise split one shift into a
            // broken, hours-losing "day" plus a bogus extra one.
            Optional<DailyTimeRecord> previousOvernightShift = openOvernightShift(employee, date, log.timestamp());
            if (previousOvernightShift.isPresent()) {
                previousOvernightShift.get().setTimeOut(time);
                updated++;
                continue;
            }

            Optional<DailyTimeRecord> existing = employee.faculty()
                    ? dtr.findFirstByFacultyIdAndRecordDate(employee.id(), date)
                    : dtr.findFirstByAdminstaffIdAndRecordDate(employee.id(), date);

            if (existing.isPresent()) {
                DailyTimeRecord record = existing.get();
                boolean afterTimeIn = record.getTimeIn() != null && time.isAfter(record.getTimeIn());
                boolean laterThanTimeOut = record.getTimeOut() == null || time.isAfter(record.getTimeOut());
                if (afterTimeIn && laterThanTimeOut) {
                    record.setTimeOut(time);
                    updated++;
                }
                continue;
            }

            LocalDateTime graceEnd = date.atTime(settings.lateAfter());

            DailyTimeRecord record = new DailyTimeRecord();
            record.setFingerprintId(log.enrollNumber());
            record.setDeviceId(deviceId);
            record.setFacultyId(employee.faculty() ? employee.id() : null);
            record.setAdminstaffId(employee.faculty() ? null : employee.id());
            record.setRecordDate(date);
            record.setTimeIn(time);
            record.setStatus(log.timestamp().isAfter(graceEnd) ? "Late" : "Present");
            record.setManualEntry(false);
            dtr.save(record);
            inserted++;
        }

        // Keys match what js/system-admin-dashboard.js reads.
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("success", true);
        result.put("message", "Sync complete.");
        result.put("total_logs_from_device", logs.size());
        result.put("inserted", inserted);
        result.put("updated_time_out", updated);
        result.put("skipped_no_matching_employee", skippedUnmapped);
        result.put("skipped_invalid", skippedInvalid);
        return result;
    }

    // How long an overnight shift can run before a following early punch is treated
    // as an unrelated new shift (a forgotten tap-out the day before) rather than
    // this one's time-out. Generous on purpose — a false "yes, it's the same
    // shift" only risks a slightly wrong time-out; missing it loses the whole
    // night's hours outright, the worse failure of the two.
    private static final Duration MAX_OVERNIGHT_SHIFT = Duration.ofHours(16);

    /**
     * True only for a punch that's plausibly closing an overnight shift still
     * open from the day before: that day has a time-in but no time-out yet, this
     * punch is before noon, and it falls within {@link #MAX_OVERNIGHT_SHIFT} of
     * that time-in. Punches are processed oldest-first, so by the time a second
     * punch the same morning is reached, this will already be false (the first
     * one closed it) and it falls through to starting a normal new day instead.
     */
    private Optional<DailyTimeRecord> openOvernightShift(EmployeeRef employee, LocalDate date, LocalDateTime punch) {
        if (!punch.toLocalTime().isBefore(LocalTime.NOON)) {
            return Optional.empty();
        }
        LocalDate previousDate = date.minusDays(1);
        Optional<DailyTimeRecord> previous = employee.faculty()
                ? dtr.findFirstByFacultyIdAndRecordDate(employee.id(), previousDate)
                : dtr.findFirstByAdminstaffIdAndRecordDate(employee.id(), previousDate);
        return previous.filter(r -> {
            if (r.getTimeIn() == null || r.getTimeOut() != null) {
                return false;
            }
            Duration sinceTimeIn = Duration.between(previousDate.atTime(r.getTimeIn()), punch);
            return !sinceTimeIn.isNegative() && sinceTimeIn.compareTo(MAX_OVERNIGHT_SHIFT) <= 0;
        });
    }

    /**
     * A punch timestamped in the future (by more than {@link #DRIFT_TOLERANCE})
     * can only mean the K40's own clock is wrong — nobody can scan ahead of
     * time. {@code ordered} is oldest-first, so its last entry is the newest.
     */
    private void checkClockDrift(List<AttendanceLog> ordered) {
        if (ordered.isEmpty()) {
            return;
        }
        LocalDateTime latest = ordered.get(ordered.size() - 1).timestamp();
        LocalDateTime now = LocalDateTime.now();
        if (latest.isBefore(now.plus(DRIFT_TOLERANCE))) {
            return;
        }
        Instant lastWarning = lastDriftWarningAt;
        if (lastWarning != null && Duration.between(lastWarning, Instant.now()).compareTo(DRIFT_WARNING_THROTTLE) < 0) {
            return;
        }
        lastDriftWarningAt = Instant.now();
        audit.log(null, "Biometric Device", "Device clock drift detected",
                "A punch was timestamped " + latest + ", ahead of the server's own clock (" + now
                        + ") — the K40's date/time setting likely needs correcting.");
    }

    private record EmployeeRef(boolean faculty, Integer id) {
    }
}
