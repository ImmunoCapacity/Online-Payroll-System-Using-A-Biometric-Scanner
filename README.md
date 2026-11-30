# PayrollPro: fingerprint in, payslip out

**An online payroll system for STI College Balayan, driven by a ZKTeco K40
biometric scanner.** Faculty and staff clock in with a fingerprint; the
system turns those punches into daily time records, checks classroom
attendance, applies leave, loans and government deductions, and sends each
employee a PDF payslip by email.

It runs on one Windows computer on campus (the scanner only exists on the
school's local network), and can be reached from anywhere through a
Cloudflare Tunnel.

---

## The life of a punch

The easiest way to understand the system is to follow a single fingerprint
from the scanner to a payslip.

```
 7:42 AM  Fingerprint on the K40  ──►  Live sync picks it up within seconds
                                        (matched to the employee by User ID)
                │
                ▼
          Daily Time Record          Time in 7:42 AM, status Present
          (Attendance Monitoring     (Late if after the grace period)
           Staff can correct it
           with a manual entry)
                │
                ▼
          Faculty Teaching Hours     For teaching staff: staff walk the
          (Classroom Rounds)         building at 7:30 AM, 1st floor first,
                                     and record beginning/ending checks
                │
                ▼
          Payroll Computation        Hours × rate, paid leave, holidays,
          (Payroll Master)           benefits, loans, SSS / PhilHealth /
                                     Pag-IBIG / tax
                │
                ▼
          Release & Distribute       PDF payslip emailed to the employee;
                                     loans and leave are settled
```

Nothing has to be typed in between: the scanner is the source of truth, and
every manual correction is kept in the audit trail.

---

## Who uses it

| Role | What their day looks like |
|---|---|
| **Attendance Monitoring Staff** | Watches attendance arrive live, records manual entries when the scanner was skipped, plans faculty schedules by semester, and does **Classroom Rounds**: every class of the day in walking order (time, then floor, then room). Maintains Rooms and Semesters. |
| **Payroll Master** | Manages employee records, computes and releases payroll per cut-off (11th–25th and 26th–10th), approves leave and loans, runs 13th month pay, and exports reports to PDF or Excel. |
| **System Administrator** | Manages user accounts, connects the biometric device, reviews the audit trail, and makes or restores database backups. |

Employees themselves never log in; they just use the scanner and receive
their payslips.

---

## What makes it different

A few problems this project solved in its own way:

- **It talks to the scanner reliably over a weak network.** On the K40's
  firmware, the SDK's usual "read the whole log" call kept failing over Wi-Fi.
  The system reads punches by date range instead, which works in a couple of
  seconds, and falls back to the old method when needed.
- **It never throws a punch away.** The scanner's memory is only cleared after
  every punch on it has been saved. A punch from a fingerprint that isn't
  linked to an employee yet stays on the device until someone links it.
- **Classroom Rounds follow the building, not the spreadsheet.** Attendance
  checks for every faculty member's classes are listed in the order a person
  actually walks them: earliest time, lowest floor, then room number.
- **Paperwork is allowed to be late.** Government IDs (SSS, PhilHealth,
  Pag-IBIG, TIN) are required, but can be entered as *To follow*; the
  notification bell keeps count until they're filled in.
- **Reports are ready to hand in.** The Attendance Report exports to one Excel
  workbook: an *Overall* sheet plus a sheet for every employee, each stamped
  with who generated it and when.
- **Leave rules match the school's.** Unused convertible leave is paid out
  automatically every January, in the cut-off that includes January 1.

---

## Built with

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, vanilla JavaScript, Bootstrap 5 (served locally, so it works offline) |
| Backend | Java 17+, Spring Boot 3 (Web, Data JPA, Mail) |
| Database | MySQL / MariaDB via XAMPP (40 tables) |
| Biometrics | ZKTeco K40 · ZKTeco Standalone SDK (`zkemkeeper.dll`) · JACOB COM bridge |
| Documents | OpenPDF for payslips and reports; Excel files written directly |
| Remote access | Cloudflare Tunnel (optional) |

---

## Getting it running

You need **Windows**, **XAMPP** (MySQL only), **JDK 17 or newer** (64-bit),
**Maven**, and for the scanner, the **ZKTeco Standalone SDK** and
**JACOB 1.21**.

1. **Database.** Start MySQL in XAMPP and import `database/payroll_schema.sql`.
   `database/sample_data.sql` adds demo employees and three pay periods; it
   needs one Payroll Master account to exist first.
2. **JACOB.** Put `jacob.jar` and `jacob-1.21-x64.dll` in `backend/lib/`.
3. **Scanner SDK.** Run `Register_SDK x64.bat` from the SDK's `x64` folder
   *as administrator*.
4. **Settings.** In `backend/src/main/resources/application.properties`, set
   your MySQL password, the first administrator account, and (optionally) the
   email account used to send payslips.
5. **Start.** Double-click **`start-payroll.bat`**. It starts MySQL, builds the
   system when the code has changed, starts the tunnel if one is set up, and
   serves everything at **http://localhost:8080**.
6. **Connect the scanner.** Log in as the System Administrator, enter the
   K40's IP address on the **Biometric Device** page, then link each person's
   scanner User ID to their employee record in **Fingerprint Registration**.

Full details: [`backend/README.md`](backend/README.md) (setup and API) and
[`DEPLOYMENT.md`](DEPLOYMENT.md) (auto-start after reboot, remote access).

> **Keep secrets out of Git.** `application.properties` holds database and
> email passwords. Don't commit real values; clear the first-administrator
> password once that account exists.

---

## Project layout

```
pages/       every screen of the system (served at /<page>.html)
js/  css/    the frontend's scripts and styles
images/      logo used on screens, payslips and reports
backend/     Spring Boot application (Java source, build file, settings)
database/    schema and optional sample data
deploy/      Cloudflare Tunnel example and unattended start script
docs/        user's guide and sample import files
vendor/      Bootstrap, icons and date picker, kept locally
```

---

## Moving to another computer

Attendance and payroll data live in the MySQL database on the server
computer, **not** in this repository. To move them, use **Utility → Backup &
Restore**: download a backup on the old computer and restore it on the new
one. Backups contain salaries and personal details, so they are never
committed.

---

*A capstone project: Online Payroll System Using a Biometric Scanner, STI
College Balayan.*
