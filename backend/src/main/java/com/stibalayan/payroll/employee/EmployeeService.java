package com.stibalayan.payroll.employee;

import com.stibalayan.payroll.common.ApiException;
import com.stibalayan.payroll.common.Validation;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Period;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Supplier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Employee Records Management (paper, module 9.1) over the two staff tables,
 * with the fields of the paper's Data Dictionary (Tables 1 and 2).
 *
 * Faculty/Admin employees (admin staff who also teach) live in admin_staff
 * with is_faculty set.
 *
 * NOTE: the staff type cannot be changed on update — the id prefix (F/A)
 * fixes which table an employee lives in. Moving someone between Faculty and
 * Admin would mean migrating their row and its DTR/payroll history.
 *
 * Employee IDs are assigned by the server: STIBLN-####-M or STIBLN-####-F,
 * the next number across both tables plus a random M/F letter that has
 * nothing to do with the employee's gender. Neither the number nor the
 * letter ever change afterward, including when gender is corrected.
 */
@Service
public class EmployeeService {

    private static final String FACULTY = "Faculty";
    private static final String ADMIN = AdminStaff.ADMIN;
    private static final String FACULTY_ADMIN = AdminStaff.FACULTY_ADMIN;

    // Paper, Tables 1 and 2: "active, inactive, resigned, terminated, on leave",
    // plus Archived — picking it here is now how an employee is archived (see apply()).
    // Active, On Leave and Archived are fixed (see isKnownStatus); the rest
    // are managed in Maintenance → Employee Status (table employee_status).
    private static final Set<String> BUILT_IN_STATUSES = Set.of("Active", "On Leave", "Archived");

    // The choices offered by the form's select boxes.
    private static final Set<String> GENDERS = new LinkedHashSet<>(List.of("Male", "Female"));
    private static final Set<String> CIVIL_STATUSES =
            new LinkedHashSet<>(List.of("Single", "Married", "Widowed", "Divorced", "Separated"));
    private static final Set<String> EMPLOYEE_TYPES =
            new LinkedHashSet<>(List.of("Full-time", "Part-time", "Contractual"));

    // Sanity limits; the columns themselves allow more.
    private static final int MIN_AGE = 18;   // the school does not hire anyone younger than 18
    private static final int MAX_AGE = 100;
    private static final LocalDate EARLIEST_HIRE_DATE = LocalDate.of(1950, 1, 1);
    private static final int MAX_DEPENDENTS = 20;
    private static final int MAX_LOAD_UNITS = 99;
    private static final BigDecimal MAX_RATE = new BigDecimal("100000.00");
    private static final BigDecimal MAX_BASIC_PAY = new BigDecimal("10000000.00");
    private static final BigDecimal MAX_LECTURE_HOURS = new BigDecimal("999.9");   // decimal(4,1)
    private static final BigDecimal MAX_OFFICE_HOURS = new BigDecimal("24.0");     // per day

    private static final String ID_PREFIX = "STIBLN-";
    /** Employee ID: STIBLN-####-M or -F (4 or more digits). */
    private static final java.util.regex.Pattern EMPLOYEE_ID = java.util.regex.Pattern.compile("^STIBLN-\\d{4,}-[MF]$");

    private final FacultyStaffRepository faculty;
    private final AdminStaffRepository admins;
    private final JdbcTemplate jdbc;

    public EmployeeService(FacultyStaffRepository faculty, AdminStaffRepository admins, JdbcTemplate jdbc) {
        this.faculty = faculty;
        this.admins = admins;
        this.jdbc = jdbc;
    }

    /** Every employee; archived ones only when asked for (Employee Records' Archived view). */
    @Transactional(readOnly = true)
    public List<EmployeeResponse> listAll(boolean includeArchived) {
        List<EmployeeResponse> result = new ArrayList<>();
        faculty.findAllByOrderByFirstnameAsc().stream().filter(f -> includeArchived || !f.isArchived())
                .forEach(f -> result.add(EmployeeResponse.of(f)));
        admins.findAllByOrderByFirstnameAsc().stream().filter(a -> includeArchived || !a.isArchived())
                .forEach(a -> result.add(EmployeeResponse.of(a)));
        return result;
    }

    /** synchronized: two employees added at the same moment never get the same number. */
    @Transactional
    public synchronized String create(EmployeeRequest request) {
        String department = request.department() == null ? "" : request.department();
        boolean builtIn = department.equals(FACULTY) || department.equals(ADMIN) || department.equals(FACULTY_ADMIN);
        if (!builtIn && !isEmployeeType(department)) {
            throw Validation.invalid("department",
                    "Choose a staff type: Faculty, Admin, Faculty/Admin, or one from Maintenance → Employee Types.");
        }
        validate(request);
        checkRank(request.instructorRank());
        // Email must be unique across BOTH tables; the database can only
        // enforce uniqueness within one table at a time.
        checkUnique(request, null);
        // The ID entered in the form, or the next STIBLN-####-M/F when left blank.
        String employeeNumber = employeeNumber(request, null);
        if (employeeNumber == null) {
            employeeNumber = ID_PREFIX + nextSequence() + "-" + randomLetter();
        }

        if (department.equals(FACULTY)) {
            FacultyStaff staff = new FacultyStaff();
            apply(staff, request);
            staff.setRatePerHourUnit(rankRate(request.instructorRank()));
            staff.setEmployeeNumber(employeeNumber);
            return "F" + saveOrExplain(() -> faculty.saveAndFlush(staff)).getId();
        }
        AdminStaff staff = new AdminStaff();
        staff.setFaculty(department.equals(FACULTY_ADMIN));
        staff.setStaffRole(department.equals(ADMIN) || department.equals(FACULTY_ADMIN) ? null : department);
        apply(staff, request);
        if (staff.isFaculty()) {
            staff.setRatePerHourUnit(rankRate(request.instructorRank()));
        }
        staff.setEmployeeNumber(employeeNumber);
        return "A" + saveOrExplain(() -> admins.saveAndFlush(staff)).getId();
    }

    @Transactional
    public void update(String id, EmployeeRequest request) {
        EmployeeId eid = EmployeeId.parse(id);
        validate(request);
        checkRank(request.instructorRank());
        checkUnique(request, eid);
        // A changed ID is used as entered; otherwise the existing ID is kept as-is.
        String entered = employeeNumber(request, eid);

        if (eid.isFaculty()) {
            FacultyStaff staff = faculty.findById(eid.number()).orElseThrow(EmployeeService::notFound);
            apply(staff, request);
            staff.setRatePerHourUnit(rankRate(request.instructorRank()));
            if (entered != null) staff.setEmployeeNumber(entered);
            saveOrExplain(() -> faculty.saveAndFlush(staff));
        } else {
            AdminStaff staff = admins.findById(eid.number()).orElseThrow(EmployeeService::notFound);
            apply(staff, request);
            if (staff.isFaculty()) {
                staff.setRatePerHourUnit(rankRate(request.instructorRank()));
            }
            if (entered != null) staff.setEmployeeNumber(entered);
            saveOrExplain(() -> admins.saveAndFlush(staff));
        }
    }

    /**
     * If this employee is Active and the given leave period covers today,
     * marks them On Leave. Employees already On Leave, archived, or in some
     * other status (e.g. already Resigned) are left alone.
     */
    @Transactional
    public void markOnLeaveIfCurrent(String id, LocalDate from, LocalDate to) {
        LocalDate today = LocalDate.now();
        if (today.isBefore(from) || today.isAfter(to)) {
            return;
        }
        StaffMember staff = find(id);
        if (!staff.isArchived() && "Active".equals(staff.getEmploymentStatus())) {
            staff.setEmploymentStatus("On Leave");
            save(staff);
        }
    }

    private StaffMember find(String id) {
        EmployeeId eid = EmployeeId.parse(id);
        return eid.isFaculty()
                ? faculty.findById(eid.number()).orElseThrow(EmployeeService::notFound)
                : admins.findById(eid.number()).orElseThrow(EmployeeService::notFound);
    }

    private void save(StaffMember staff) {
        if (staff instanceof FacultyStaff f) {
            faculty.saveAndFlush(f);
        } else {
            admins.saveAndFlush((AdminStaff) staff);
        }
    }

    /**
     * Field-by-field checks, in the order the form shows them; the error names
     * the field so the page can show it beside the input. The same rules run
     * in the browser (js/form-validation.js).
     */
    private void validate(EmployeeRequest r) {
        Validation.name(r.firstName(), "firstName", "First name", true);
        Validation.name(r.middleName(), "middleName", "Middle name", false);
        Validation.name(r.lastName(), "lastName", "Last name", true);
        if (r.gender() == null || r.gender().isBlank()) {
            throw Validation.invalid("gender", "Gender is required.");
        }
        oneOf(r.gender(), GENDERS, "gender", "Gender");

        LocalDate today = LocalDate.now();
        LocalDate birthdate = Validation.date(r.birthdate(), "birthdate", "Birthdate", true);
        if (birthdate.isAfter(today)) {
            throw Validation.invalid("birthdate", "Birthdate can't be in the future.");
        }
        if (birthdate.isAfter(today.minusYears(MIN_AGE))) {
            throw Validation.invalid("birthdate", "The employee must be at least " + MIN_AGE + " years old.");
        }
        if (birthdate.isBefore(today.minusYears(MAX_AGE))) {
            throw Validation.invalid("birthdate", "Birthdate must make the employee at most " + MAX_AGE + " years old.");
        }
        if (r.civilStatus() == null || r.civilStatus().isBlank()) {
            throw Validation.invalid("civilStatus", "Civil status is required.");
        }
        oneOf(r.civilStatus(), CIVIL_STATUSES, "civilStatus", "Civil status");
        if (r.dependents() == null) {
            throw Validation.invalid("dependents", "Number of dependents is required.");
        }
        Validation.wholeNumber(r.dependents(), "dependents", "Number of dependents", MAX_DEPENDENTS);
        if (r.address() == null || r.address().isBlank()) {
            throw Validation.invalid("address", "Address is required.");
        }
        Validation.optionalText(r.address(), "address", "Address", 255);
        Validation.email(r.email(), "email", "Email");
        Validation.phone(r.phone(), "phone", "Contact number");

        LocalDate dateHired = Validation.date(r.dateHired(), "dateHired", "Date hired", true);
        if (dateHired.isAfter(today)) {
            throw Validation.invalid("dateHired", "Date hired can't be in the future.");
        }
        if (dateHired.isBefore(EARLIEST_HIRE_DATE)) {
            throw Validation.invalid("dateHired", "Date hired can't be before " + EARLIEST_HIRE_DATE.getYear() + ".");
        }
        if (birthdate != null && dateHired.isBefore(birthdate.plusYears(MIN_AGE))) {
            throw Validation.invalid("dateHired", "Date hired must be at least " + MIN_AGE + " years after the birthdate.");
        }
        if (r.status() != null && !r.status().isBlank() && !isKnownStatus(r.status())) {
            throw Validation.invalid("status",
                    "Choose an employment status from the list (add new ones in Maintenance).");
        }
        if (r.employeeType() == null || r.employeeType().isBlank()) {
            throw Validation.invalid("employeeType", "Employee type is required.");
        }
        oneOf(r.employeeType(), EMPLOYEE_TYPES, "employeeType", "Employee type");

        // Which of the Faculty/Admin section's fields apply (and so are
        // required) follows the same rule as which ones the form shows.
        String department = r.department() == null ? "" : r.department();
        boolean faculty = department.equals(FACULTY) || department.equals(FACULTY_ADMIN);
        boolean admin = department.equals(ADMIN) || department.equals(FACULTY_ADMIN) || isEmployeeType(department);

        if (faculty && (r.instructorRank() == null || r.instructorRank().isBlank())) {
            throw Validation.invalid("instructorRank", "Instructor rank is required.");
        }
        Validation.optionalText(r.instructorRank(), "instructorRank", "Instructor rank", 20);

        // rate is the office Rate per Hour (Admin/Faculty-Admin/other Admin-like
        // types only — pure Faculty's Rate per Hour/Unit is set automatically
        // from Instructor Rank, never typed in).
        if (admin && r.rate() == null) {
            throw Validation.invalid("rate", "Rate is required.");
        }
        Validation.money(r.rate(), "rate", "Rate", MAX_RATE);

        // Faculty have no basic pay (see apply()); Admin and Faculty/Admin must enter one.
        if (admin && r.basicPay() == null) {
            throw Validation.invalid("basicPay", "Basic pay is required.");
        }
        Validation.money(r.basicPay(), "basicPay", "Basic pay", MAX_BASIC_PAY);

        if (faculty && r.loadUnits() == null) {
            throw Validation.invalid("loadUnits", "Load units is required.");
        }
        Validation.wholeNumber(r.loadUnits(), "loadUnits", "Load units", MAX_LOAD_UNITS);

        if (faculty && r.lectureHours() == null) {
            throw Validation.invalid("lectureHours", "Lecture hours is required.");
        }
        Validation.decimal(r.lectureHours(), "lectureHours", "Lecture hours", 1, MAX_LECTURE_HOURS);

        if (admin && (r.officeDepartment() == null || r.officeDepartment().isBlank())) {
            throw Validation.invalid("officeDepartment", "Department is required.");
        }
        Validation.optionalText(r.officeDepartment(), "officeDepartment", "Department", 50);

        if (admin && r.officeHours() == null) {
            throw Validation.invalid("officeHours", "Office hours is required.");
        }
        Validation.decimal(r.officeHours(), "officeHours", "Office hours", 1, MAX_OFFICE_HOURS);

        if (r.sssId() == null || r.sssId().isBlank()) {
            throw Validation.invalid("sssId", "SSS No. is required. Type \"To follow\" if it isn't available yet.");
        }
        Validation.governmentId(r.sssId(), "sssId", "SSS No.", 10);

        if (r.philhealthId() == null || r.philhealthId().isBlank()) {
            throw Validation.invalid("philhealthId", "PhilHealth No. is required. Type \"To follow\" if it isn't available yet.");
        }
        Validation.governmentId(r.philhealthId(), "philhealthId", "PhilHealth No.", 12);

        if (r.pagibigId() == null || r.pagibigId().isBlank()) {
            throw Validation.invalid("pagibigId", "Pag-IBIG No. is required. Type \"To follow\" if it isn't available yet.");
        }
        Validation.governmentId(r.pagibigId(), "pagibigId", "Pag-IBIG No.", 12);

        if (r.tinId() == null || r.tinId().isBlank()) {
            throw Validation.invalid("tinId", "TIN is required. Type \"To follow\" if it isn't available yet.");
        }
        Validation.governmentId(r.tinId(), "tinId", "TIN", 9, 12, 14);

        Validation.optionalText(r.notes(), "notes", "Notes", 1000);
    }

    /** An optional choice from a fixed list (the form's select options). */
    private static void oneOf(String value, Set<String> allowed, String field, String label) {
        if (value != null && !value.isBlank() && !allowed.contains(value.trim())) {
            throw Validation.invalid(field, label + " must be one of: " + String.join(", ", allowed) + ".");
        }
    }

    /**
     * The next Employee ID number, zero-padded to 4 digits: one more than the
     * highest STIBLN number in either staff table (archived employees included,
     * so a number is never reused).
     */
    private String nextSequence() {
        Integer max = jdbc.queryForObject(
                "SELECT MAX(CAST(SUBSTRING(employee_number, 8, LENGTH(employee_number) - 9) AS UNSIGNED)) FROM ("
                + " SELECT employee_number FROM faculty_staff UNION ALL SELECT employee_number FROM admin_staff) t"
                + " WHERE employee_number REGEXP '^STIBLN-[0-9]+-[MF]$'", Integer.class);
        return String.format("%04d", (max == null ? 0 : max) + 1);
    }

    /** The Employee ID (STIBLN-####-M/F) of an employee, e.g. right after it was created. */
    @Transactional(readOnly = true)
    public String employeeNumberOf(String id) {
        return find(id).getEmployeeNumber();
    }

    /** A random M or F for a new Employee ID's trailing letter — it has nothing to do with gender. */
    private static String randomLetter() {
        return java.util.concurrent.ThreadLocalRandom.current().nextBoolean() ? "M" : "F";
    }

    /**
     * The Employee ID entered in the form, upper-cased, or null when left blank.
     * Format STIBLN-####-M/F (EMPLOYEE_ID: 4 or more digits, at most 20
     * characters since the payroll table keeps it too), and not used by any
     * other employee, archived ones included. The trailing letter is free —
     * it no longer has to match gender.
     */
    private String employeeNumber(EmployeeRequest r, EmployeeId current) {
        String id = r.employeeNumber() == null ? "" : r.employeeNumber().trim().toUpperCase();
        if (id.isEmpty()) {
            return null;
        }
        if (id.length() > 20 || !EMPLOYEE_ID.matcher(id).matches()) {
            throw Validation.invalid("employeeNumber",
                    "Employee ID must look like STIBLN-0037-M: STIBLN, a dash, at least 4 digits, a dash, then M or F.");
        }
        boolean taken;
        if (current == null) {
            taken = faculty.existsByEmployeeNumber(id) || admins.existsByEmployeeNumber(id);
        } else if (current.isFaculty()) {
            taken = faculty.existsByEmployeeNumberAndIdNot(id, current.number()) || admins.existsByEmployeeNumber(id);
        } else {
            taken = admins.existsByEmployeeNumberAndIdNot(id, current.number()) || faculty.existsByEmployeeNumber(id);
        }
        if (taken) {
            throw Validation.invalid("employeeNumber", "This Employee ID is already used by another employee.");
        }
        return id;
    }

    /** An Instructor Rank must be one of the ranks in Maintenance (table employee_rank). */
    private void checkRank(String rank) {
        if (rank == null || rank.isBlank()) {
            return;
        }
        Integer known = jdbc.queryForObject("SELECT COUNT(*) FROM employee_rank WHERE rank_name = ?", Integer.class, rank.trim());
        if (known == null || known == 0) {
            throw Validation.invalid("instructorRank", "Choose an instructor rank from the list (add new ranks in Maintenance).");
        }
    }

    /**
     * The chosen Instructor Rank's standard rate per hour — the sole source
     * of a Faculty/Faculty-Admin employee's Rate per Hour/Unit (a read-only
     * field in Employee Records that follows the rank; never typed in).
     * checkRank() already confirmed the rank exists.
     */
    private BigDecimal rankRate(String rank) {
        BigDecimal rate = jdbc.queryForObject(
                "SELECT rate_per_hour FROM employee_rank WHERE rank_name = ?", BigDecimal.class, rank.trim());
        return rate == null ? BigDecimal.ZERO.setScale(2) : rate;
    }

    /** Whether name is one of the "Admin-like" types the Payroll Master added in Maintenance (table employee_type). */
    private boolean isEmployeeType(String name) {
        if (name == null || name.isBlank()) {
            return false;
        }
        Integer known = jdbc.queryForObject("SELECT COUNT(*) FROM employee_type WHERE type_name = ?", Integer.class, name.trim());
        return known != null && known > 0;
    }

    /** A valid Employment Status: one of the three built-ins, or one added in Maintenance (table employee_status). */
    private boolean isKnownStatus(String name) {
        if (BUILT_IN_STATUSES.contains(name)) {
            return true;
        }
        Integer known = jdbc.queryForObject("SELECT COUNT(*) FROM employee_status WHERE status_name = ?", Integer.class, name.trim());
        return known != null && known > 0;
    }

    /** Email must be unique across both staff tables. */
    private void checkUnique(EmployeeRequest r, EmployeeId current) {
        String email = trim(r.email());
        boolean emailTaken;
        if (current == null) {
            emailTaken = faculty.existsByEmailAddressIgnoreCase(email) || admins.existsByEmailAddressIgnoreCase(email);
        } else if (current.isFaculty()) {
            emailTaken = faculty.existsByEmailAddressIgnoreCaseAndIdNot(email, current.number())
                    || admins.existsByEmailAddressIgnoreCase(email);
        } else {
            emailTaken = admins.existsByEmailAddressIgnoreCaseAndIdNot(email, current.number())
                    || faculty.existsByEmailAddressIgnoreCase(email);
        }
        if (emailTaken) {
            throw Validation.invalid("email", "This email address is already used by another employee.");
        }
    }

    /** Copies a validated request onto the entity. */
    private static void apply(StaffMember staff, EmployeeRequest r) {
        staff.setFirstname(trim(r.firstName()));
        staff.setMiddlename(blankToNull(r.middleName()));
        staff.setLastname(trim(r.lastName()));
        staff.setEmailAddress(trim(r.email()));
        staff.setContactNumber(trim(r.phone()));
        String status = r.status() == null || r.status().isBlank() ? "Active" : r.status();
        staff.setEmploymentStatus(status);
        // "Archived" is just another status choice on the form now; keep the
        // is_archived flag (used to hide/show the employee) in sync with it.
        if ("Archived".equals(status)) {
            if (!staff.isArchived()) {
                staff.setArchived(true);
                staff.setArchivedAt(LocalDateTime.now());
            }
        } else if (staff.isArchived()) {
            staff.setArchived(false);
            staff.setArchivedAt(null);
        }
        staff.setDateHired(parseDate(r.dateHired(), "Date hired"));
        // Notes are no longer on the form; keep any saved ones unless notes are sent.
        if (r.notes() != null) {
            staff.setNotes(trim(r.notes()));
        }
        // Faculty have no basic pay (Admin and Faculty/Admin do).
        staff.setBasicPay(staff instanceof FacultyStaff ? null : r.basicPay());

        staff.setGender(blankToNull(r.gender()));
        String birthdateText = blankToNull(r.birthdate());
        LocalDate birthdate = birthdateText == null ? null : parseDate(birthdateText, "Birthdate");
        if (birthdate != null && birthdate.isAfter(LocalDate.now())) {
            throw unprocessable("Birthdate can't be in the future.");
        }
        staff.setBirthdate(birthdateText);
        staff.setAge(birthdate == null ? null : Period.between(birthdate, LocalDate.now()).getYears());
        staff.setCivilStatus(blankToNull(r.civilStatus()));
        staff.setDependentNumber(r.dependents());
        staff.setAddress(blankToNull(r.address()));
        staff.setEmployeeType(blankToNull(r.employeeType()));
        staff.setSssId(govId(r.sssId()));
        staff.setPhilhealthId(govId(r.philhealthId()));
        staff.setPagibigId(govId(r.pagibigId()));
        staff.setTinId(govId(r.tinId()));

        // Rate per Hour/Unit (teaching) is set separately, from the chosen
        // Instructor Rank (EmployeeService.rankRate) — never from the request.
        if (staff instanceof FacultyStaff f) {
            f.setInstructorRank(blankToNull(r.instructorRank()));
            f.setLoadUnits(r.loadUnits());
            f.setLectureHours(r.lectureHours());
        } else if (staff instanceof AdminStaff a) {
            a.setRatePerHour(r.rate());
            a.setDepartment(blankToNull(r.officeDepartment()));
            a.setOfficeHours(r.officeHours());
            // Faculty/Admin also teach, so they keep the faculty fields too.
            a.setInstructorRank(a.isFaculty() ? blankToNull(r.instructorRank()) : null);
            a.setLoadUnits(a.isFaculty() ? r.loadUnits() : null);
            a.setLectureHours(a.isFaculty() ? r.lectureHours() : null);
        }
    }

    private static LocalDate parseDate(String value, String label) {
        try {
            return LocalDate.parse(trim(value));
        } catch (DateTimeParseException e) {
            throw unprocessable(label + " must be a valid date (YYYY-MM-DD).");
        }
    }

    private static <T> T saveOrExplain(Supplier<T> save) {
        try {
            return save.get();
        } catch (DataIntegrityViolationException e) {
            // Most likely the email_address UNIQUE constraint.
            throw unprocessable("Could not save employee — the email address may already be in use.");
        }
    }

    private static String trim(String value) {
        return value == null ? "" : value.trim();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /** A government ID as stored: "To follow" in its standard spelling, else the trimmed number. */
    private static String govId(String value) {
        return Validation.isToFollow(value) ? Validation.TO_FOLLOW : blankToNull(value);
    }

    private static ApiException unprocessable(String message) {
        return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, message);
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "Employee not found.");
    }
}
