package com.stibalayan.payroll.semester;

import com.stibalayan.payroll.audit.AuditService;
import com.stibalayan.payroll.auth.AuthInterceptor;
import com.stibalayan.payroll.auth.RequireModule;
import com.stibalayan.payroll.auth.SystemModule;
import com.stibalayan.payroll.common.ApiException;
import com.stibalayan.payroll.common.Validation;
import jakarta.servlet.http.HttpServletRequest;
import java.sql.Date;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Maintenance → Semesters (table semester) — Attendance Monitoring Staff.
 * The school's terms with their dates; Faculty Schedule filters classes by
 * a semester's dates. One semester can be marked current (the default
 * filter); marking another current unmarks the old one.
 *
 * GET    /api/semesters        [{ id, term, schoolYear, label, startDate, endDate, current }]
 *                              (also Payroll Master, for Faculty Schedule's filter)
 * POST   /api/semesters        { term, schoolYear, startDate, endDate, current }  add
 * PUT    /api/semesters/{id}   same body                                        edit
 * DELETE /api/semesters/{id}   remove (nothing else references a semester)
 */
@RestController
@RequestMapping("/api/semesters")
@RequireModule(SystemModule.SEMESTER_MANAGEMENT)
public class SemesterController {

    static final List<String> TERMS = List.of("1st Semester", "2nd Semester", "Summer");
    private static final Pattern SCHOOL_YEAR = Pattern.compile("^(\\d{4})\\s*[-–]\\s*(\\d{4})$");
    /** Longest a term may be: a year, so a typo like 2072 is caught. */
    private static final int MAX_DAYS = 366;

    private final JdbcTemplate jdbc;
    private final AuditService audit;

    public SemesterController(JdbcTemplate jdbc, AuditService audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @GetMapping
    @RequireModule(SystemModule.FACULTY_SCHEDULE)
    public Map<String, Object> list() {
        return Map.of("success", true, "semesters", semesters());
    }

    @PostMapping
    @Transactional
    public Map<String, Object> add(@RequestBody Map<String, Object> body, HttpServletRequest http) {
        Input in = read(body, null);
        if (in.current) {
            jdbc.update("UPDATE semester SET is_current = 0");
        }
        jdbc.update("INSERT INTO semester (term, school_year, start_date, end_date, is_current) VALUES (?, ?, ?, ?, ?)",
                in.term, in.schoolYear, Date.valueOf(in.start), Date.valueOf(in.end), in.current ? 1 : 0);
        audit.log(AuthInterceptor.currentUser(http).id(), "Semester Maintenance", "Added", in.describe());
        return Map.of("success", true, "semesters", semesters());
    }

    @PutMapping("/{id}")
    @Transactional
    public Map<String, Object> edit(@PathVariable int id, @RequestBody Map<String, Object> body, HttpServletRequest http) {
        String old = find(id);
        Input in = read(body, id);
        if (in.current) {
            jdbc.update("UPDATE semester SET is_current = 0 WHERE semester_id <> ?", id);
        }
        jdbc.update("UPDATE semester SET term = ?, school_year = ?, start_date = ?, end_date = ?, is_current = ? WHERE semester_id = ?",
                in.term, in.schoolYear, Date.valueOf(in.start), Date.valueOf(in.end), in.current ? 1 : 0, id);
        audit.log(AuthInterceptor.currentUser(http).id(), "Semester Maintenance", "Updated", old + " → " + in.describe());
        return Map.of("success", true, "semesters", semesters());
    }

    @DeleteMapping("/{id}")
    @Transactional
    public Map<String, Object> remove(@PathVariable int id, HttpServletRequest http) {
        String label = find(id);
        jdbc.update("DELETE FROM semester WHERE semester_id = ?", id);
        audit.log(AuthInterceptor.currentUser(http).id(), "Semester Maintenance", "Removed", label);
        return Map.of("success", true, "semesters", semesters());
    }

    // ---------------------------------------------------------------

    private record Input(String term, String schoolYear, LocalDate start, LocalDate end, boolean current) {
        String describe() {
            return term + " " + schoolYear + " (" + start + " to " + end + (current ? ", current" : "") + ")";
        }
    }

    private Input read(Map<String, Object> body, Integer currentId) {
        String term = Validation.requiredText(str(body.get("term")), "term", "Term", 20);
        if (!TERMS.contains(term)) {
            throw Validation.invalid("term", "Term must be 1st Semester, 2nd Semester or Summer.");
        }

        String yearText = Validation.requiredText(str(body.get("schoolYear")), "schoolYear", "School year", 20);
        Matcher m = SCHOOL_YEAR.matcher(yearText);
        if (!m.matches() || Integer.parseInt(m.group(2)) != Integer.parseInt(m.group(1)) + 1) {
            throw Validation.invalid("schoolYear", "School year must be two consecutive years, like 2026-2027.");
        }
        int firstYear = Integer.parseInt(m.group(1));
        if (firstYear < 2000 || firstYear > 2099) {
            throw Validation.invalid("schoolYear", "School year must be between 2000-2001 and 2099-2100.");
        }
        String schoolYear = m.group(1) + "-" + m.group(2);

        LocalDate start = Validation.date(str(body.get("startDate")), "startDate", "Start date", true);
        LocalDate end = Validation.date(str(body.get("endDate")), "endDate", "End date", true);
        if (!end.isAfter(start)) {
            throw Validation.invalid("endDate", "End date must be after the start date.");
        }
        if (ChronoUnit.DAYS.between(start, end) > MAX_DAYS) {
            throw Validation.invalid("endDate", "A semester can be at most a year long.");
        }
        // The semester must fall within its school year (e.g. 2026-2027: Jan 1, 2026 – Dec 31, 2027).
        if (start.getYear() < firstYear || end.getYear() > firstYear + 1) {
            throw Validation.invalid("startDate", "The dates must fall within school year " + schoolYear + ".");
        }

        Integer taken = jdbc.queryForObject("SELECT COUNT(*) FROM semester WHERE school_year = ? AND term = ?"
                + (currentId == null ? "" : " AND semester_id <> " + currentId), Integer.class, schoolYear, term);
        if (taken != null && taken > 0) {
            throw Validation.invalid("term", term + " " + schoolYear + " already exists.");
        }
        // Terms of the school shouldn't overlap: a date belongs to one semester at most.
        List<String> overlap = jdbc.query("SELECT term, school_year FROM semester WHERE start_date <= ? AND end_date >= ?"
                        + (currentId == null ? "" : " AND semester_id <> " + currentId) + " LIMIT 1",
                (rs, i) -> rs.getString("term") + " " + rs.getString("school_year"), Date.valueOf(end), Date.valueOf(start));
        if (!overlap.isEmpty()) {
            throw Validation.invalid("startDate", "These dates overlap " + overlap.get(0) + ".");
        }

        boolean current = Boolean.TRUE.equals(body.get("current"));
        return new Input(term, schoolYear, start, end, current);
    }

    private List<Map<String, Object>> semesters() {
        return jdbc.query("SELECT semester_id, term, school_year, start_date, end_date, is_current FROM semester "
                        + "ORDER BY start_date DESC",
                (rs, i) -> {
                    Map<String, Object> s = new LinkedHashMap<>();
                    s.put("id", rs.getInt("semester_id"));
                    s.put("term", rs.getString("term"));
                    s.put("schoolYear", rs.getString("school_year"));
                    s.put("label", rs.getString("term") + " " + rs.getString("school_year").replace("-", "–"));
                    s.put("startDate", rs.getDate("start_date").toLocalDate().toString());
                    s.put("endDate", rs.getDate("end_date").toLocalDate().toString());
                    s.put("current", rs.getBoolean("is_current"));
                    return s;
                });
    }

    private String find(int id) {
        List<String> found = jdbc.query("SELECT term, school_year FROM semester WHERE semester_id = ?",
                (rs, i) -> rs.getString("term") + " " + rs.getString("school_year"), id);
        if (found.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Semester not found.");
        }
        return found.get(0);
    }

    private static String str(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
