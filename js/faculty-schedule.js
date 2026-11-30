/**
 * Faculty Schedule — planned classes (api/faculty-schedule).
 *
 * Two views on one page:
 *   1. the list of faculty (Faculty and Faculty/Admin staff);
 *   2. one faculty member (faculty-schedule.html?employee=F2): the Add Class
 *      form and their day/week schedule.
 *
 * Everyone with DTR access can view; adding, editing, cancelling and
 * restoring classes is for the Payroll Master and Attendance Monitoring
 * Staff (the server enforces this; the form and buttons are only hidden
 * here). "Archive All Schedules" (clears out classes already held) and
 * permanently deleting one class are both Attendance Monitoring Staff
 * only. The grace period for classroom checks is fixed at 15 minutes.
 * Whether a class was actually taught is recorded in Faculty Teaching
 * Hours, not here.
 */
(function () {
    'use strict';

    PayrollProLayout.init({
        activeNav: 'dtr',
        institution: {
            name: 'STI Balayan',
            short: 'STI'
        },
        notifications: true
    });

    var currentRole = (function () {
        try {
            return JSON.parse(localStorage.getItem('ppUser') || '{}').role;
        } catch (e) {
            return null;
        }
    })();
    var canManage = currentRole === 'Payroll Master' || currentRole === 'Attendance Monitoring Staff';
    var canArchive = currentRole === 'Attendance Monitoring Staff';

    var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    var INACTIVE = ['Inactive', 'Resigned', 'Terminated'];

    var teachers = [];
    var rooms = [];           // from Maintenance → Rooms (api/rooms)
    var weekCounts = {};      // employeeId -> classes this week (or in the chosen semester)
    var semesters = [];       // from Maintenance → Semesters (api/semesters)
    var semesterId = '';      // chosen semester ('' = no semester: this week / any date)
    var lastAnchor = '';      // the date the schedule is showing (restored if a typed date is rejected)
    var teacher = null;       // the faculty member being viewed
    var view = 'week';
    var classes = [];
    var current = null;       // class open in the detail modal
    var editingId = null;     // class loaded into the form for editing

    var el = function (id) { return document.getElementById(id); };
    var listView = el('listView');
    var facultyView = el('facultyView');
    var anchorDate = el('anchorDate');
    var classBody = el('classBody');
    var emptyState = el('emptyState');
    var classForm = el('classForm');
    var cancelForm = el('cancelForm');
    var detailModal = new bootstrap.Modal(el('detailModal'));
    var cancelModal = new bootstrap.Modal(el('cancelModal'));

    // ---------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------

    function api(url, options) {
        return fetch(url, options).then(function (r) { return r.json(); });
    }

    function postJson(url, body, method) {
        return api(url, {
            method: method || 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {})
        });
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }

    function iso(d) {
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    function parseIso(text) {
        var p = text.split('-').map(Number);
        return new Date(p[0], p[1] - 1, p[2]);
    }

    function addDays(text, days) {
        var d = parseIso(text);
        d.setDate(d.getDate() + days);
        return iso(d);
    }

    /** "1st Floor" sorts before "2nd Floor"; floors without a leading number sort last, alphabetically. */
    function floorSortKey(floor) {
        var m = /^(\d+)/.exec(String(floor || '').trim());
        return m ? Number(m[1]) : Infinity;
    }

    function compareFloors(a, b) {
        var ka = floorSortKey(a), kb = floorSortKey(b);
        return ka !== kb ? ka - kb : String(a).localeCompare(String(b));
    }

    function loadRooms() {
        return api('api/rooms').then(function (data) {
            rooms = data.success ? data.rooms.slice().sort(function (a, b) {
                var byFloor = compareFloors(a.floorLevel, b.floorLevel);
                return byFloor !== 0 ? byFloor : a.name.localeCompare(b.name);
            }) : [];
            populateRoomSelect();
        }).catch(function () { rooms = []; });
    }

    /** Keeps whatever room is currently selected (even a legacy one no longer in the list). */
    function populateRoomSelect() {
        var select = el('classRoom');
        var current = select.value;
        select.innerHTML = '<option value="">— No room —</option>' + rooms.map(function (r) {
            return '<option value="' + escapeHtml(r.name) + '">' + escapeHtml(r.name) + ' — ' + escapeHtml(r.floorLevel) + '</option>';
        }).join('');
        setRoomValue(current);
    }

    /** Selects a room by name, adding it as a one-off option first if it's not in the managed list (legacy data). */
    function setRoomValue(name) {
        var select = el('classRoom');
        if (name && !rooms.some(function (r) { return r.name === name; })) {
            select.insertAdjacentHTML('beforeend', '<option value="' + escapeHtml(name) + '">' + escapeHtml(name) + ' (not in Rooms)</option>');
        }
        select.value = name || '';
    }

    /** Monday of the week containing the date. */
    function weekStart(text) {
        var d = parseIso(text);
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        return iso(d);
    }

    function prettyDate(text) {
        var d = parseIso(text);
        return DAY_NAMES[d.getDay()] + ', ' + d.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });
    }

    function time12(hhmm) {
        if (!hhmm) return '—';
        var p = hhmm.split(':').map(Number);
        return (p[0] % 12 || 12) + ':' + String(p[1]).padStart(2, '0') + ' ' + (p[0] >= 12 ? 'PM' : 'AM');
    }

    function employeeStatusBadge(status) {
        var cls = status === 'Active' ? 'pp-badge-present' : status === 'On Leave' ? 'pp-badge-late' : 'pp-badge-absent';
        return '<span class="pp-badge ' + cls + '">' + escapeHtml(status || '—') + '</span>';
    }

    function thisWeek() {
        var from = weekStart(iso(new Date()));
        return { from: from, to: addDays(from, 6) };
    }

    // ---------------------------------------------------------------
    // Semester filter (Maintenance → Semesters)
    // ---------------------------------------------------------------

    function semester() {
        return semesters.find(function (s) { return String(s.id) === String(semesterId); }) || null;
    }

    function loadSemesters() {
        return api('api/semesters').then(function (data) {
            semesters = data.success ? data.semesters : [];
        }).catch(function () { semesters = []; }).then(function () {
            var options = semesters.map(function (s) {
                return '<option value="' + s.id + '">' + escapeHtml(s.label) + (s.current ? ' (current)' : '') + '</option>';
            }).join('');
            el('semesterFilter').innerHTML = '<option value="">This week</option>' + options;
            el('semesterFilterSchedule').innerHTML = '<option value="">Any date</option>' + options;
            // A link to a specific date (?date=) opens the semester containing it; otherwise the current one.
            var linked = new URLSearchParams(window.location.search).get('date');
            var start = linked
                ? semesters.find(function (s) { return linked >= s.startDate && linked <= s.endDate; })
                : semesters.find(function (s) { return s.current; });
            setSemester(start ? String(start.id) : '');
        });
    }

    /** Chooses a semester in both dropdowns and keeps the date picker inside it. */
    function setSemester(id) {
        semesterId = id || '';
        el('semesterFilter').value = semesterId;
        el('semesterFilterSchedule').value = semesterId;
        var s = semester();
        el('classCountHeader').textContent = s ? 'Classes This Semester' : 'Classes This Week';
        if (anchorDate._flatpickr) {
            anchorDate._flatpickr.set('minDate', s ? s.startDate : null);
            anchorDate._flatpickr.set('maxDate', s ? s.endDate : null);
        }
        anchorDate.min = s ? s.startDate : '';
        anchorDate.max = s ? s.endDate : '';
        clampAnchor();
    }

    /** Moves the date into the chosen semester: today if it's inside, else the semester's first day. */
    function clampAnchor() {
        var s = semester();
        if (!s) return;
        var a = anchorDate.value || iso(new Date());
        if (a < s.startDate || a > s.endDate) {
            var today = iso(new Date());
            a = today >= s.startDate && today <= s.endDate ? today : s.startDate;
        }
        setAnchor(a);
    }

    function setAnchor(value) {
        if (anchorDate._flatpickr) anchorDate._flatpickr.setDate(value, false);
        else anchorDate.value = value;
    }

    /** Previous/Next/Today only lead to dates inside the chosen semester. */
    function updateRangeButtons() {
        var s = semester();
        var r = range();
        var today = iso(new Date());
        el('prevRange').disabled = !!(s && r.from <= s.startDate);
        el('nextRange').disabled = !!(s && r.to >= s.endDate);
        el('todayBtn').disabled = !!(s && (today < s.startDate || today > s.endDate));
    }

    // ---------------------------------------------------------------
    // 1. Faculty list
    // ---------------------------------------------------------------

    function loadTeachers() {
        var s = semester();
        var week = s ? { from: s.startDate, to: s.endDate } : thisWeek();
        return Promise.all([
            api('api/faculty-schedule/teachers'),
            api('api/faculty-schedule/classes?from=' + week.from + '&to=' + week.to)
        ]).then(function (results) {
            if (!results[0].success) throw new Error(results[0].message || 'Could not load faculty.');
            teachers = results[0].teachers;
            weekCounts = {};
            (results[1].success ? results[1].classes : []).forEach(function (c) {
                if (c.scheduleStatus !== 'Cancelled') {
                    weekCounts[c.employeeId] = (weekCounts[c.employeeId] || 0) + 1;
                }
            });
        });
    }

    function renderFacultyList() {
        var q = el('facultySearch').value.trim().toLowerCase();
        var type = el('facultyTypeFilter').value;
        var shown = teachers.filter(function (t) {
            var searchMatch = !q || (t.displayName + ' ' + t.employeeNumber).toLowerCase().indexOf(q) !== -1;
            var typeMatch = type === 'all' || t.type === type;
            return searchMatch && typeMatch;
        });

        if (!shown.length) {
            el('facultyBody').innerHTML = '';
            el('facultyEmpty').textContent = teachers.length
                ? 'No faculty match the search.'
                : 'No faculty yet. Add Faculty or Faculty/Admin staff in Employee Records.';
            el('facultyEmpty').classList.remove('d-none');
            return;
        }
        el('facultyEmpty').classList.add('d-none');
        el('facultyBody').innerHTML = shown.map(function (t) {
            return '<tr class="pp-row-clickable" tabindex="0" role="button" data-employee="' + escapeHtml(t.id) + '" ' +
                    'aria-label="Open the schedule of ' + escapeHtml(t.displayName) + '">' +
                '<td>' + escapeHtml(t.employeeNumber) + '</td>' +
                '<td><strong>' + escapeHtml(t.displayName) + '</strong></td>' +
                '<td>' + escapeHtml(PayrollProLayout.staffTypeLabel(t.type)) + '</td>' +
                '<td class="text-end">' + (weekCounts[t.id] || 0) + '</td>' +
            '</tr>';
        }).join('');
    }

    // ---------------------------------------------------------------
    // 2. One faculty member
    // ---------------------------------------------------------------

    function range() {
        var a = anchorDate.value || iso(new Date());
        if (view === 'day') return { from: a, to: a };
        var from = weekStart(a);
        return { from: from, to: addDays(from, 6) };
    }

    function attendanceBadge(status) {
        if (!status) return '';
        var cls = { Incomplete: 'incomplete', Pending: 'pending', Approved: 'approved', Rejected: 'rejected' }[status] || 'not-checked';
        return ' <span class="fm-status ' + cls + '" title="Faculty Teaching Hours">' + escapeHtml(status === 'Pending' ? 'Checked · pending' : status) + '</span>';
    }

    function statusCell(c) {
        if (c.scheduleStatus === 'Cancelled') {
            return '<span class="fm-status cancelled" title="' + escapeHtml(c.statusReason || '') + '">Cancelled</span>';
        }
        return '<span class="fm-status scheduled">Scheduled</span>' +
            (c.overlapsWith.length ? '<span class="fm-flag" title="Overlaps another class of this faculty member"><i class="bi bi-exclamation-triangle-fill"></i> Overlap</span>' : '') +
            attendanceBadge(c.attendanceStatus);
    }

    function formShown() {
        return !el('classFormCol').classList.contains('d-none');
    }

    function showFaculty(employeeId) {
        teacher = teachers.find(function (t) { return t.id === employeeId; });
        if (!teacher) {
            showList();
            PPToast.error('That faculty member was not found.');
            return;
        }
        listView.classList.add('d-none');
        facultyView.classList.remove('d-none');
        window.scrollTo(0, 0);

        el('facultyName').textContent = teacher.displayName;
        el('facultyMeta').innerHTML = escapeHtml(teacher.employeeNumber) + ' · ' + employeeStatusBadge(teacher.status);

        // Payroll Master / Attendance Monitoring Staff get the Add Class form beside the schedule.
        var showForm = canManage && INACTIVE.indexOf(teacher.status) === -1;
        el('classFormCol').classList.toggle('d-none', !showForm);
        el('scheduleCol').className = showForm ? 'col-xl-8' : 'col-12';
        el('btnArchiveFacultySchedule').classList.toggle('d-none', !canArchive);
        resetForm();
        loadClasses();
    }

    function showList() {
        teacher = null;
        facultyView.classList.add('d-none');
        listView.classList.remove('d-none');
        renderFacultyList();
    }

    function loadClasses() {
        if (!teacher) return Promise.resolve();
        clampAnchor();
        lastAnchor = anchorDate.value;
        var r = range();
        var s = semester();
        el('rangeLabel').textContent = (view === 'day'
            ? prettyDate(r.from)
            : 'Week of ' + prettyDate(r.from) + ' – ' + prettyDate(r.to)) + (s ? ' · ' + s.label : '');
        updateRangeButtons();
        classBody.innerHTML = '<tr><td colspan="3" class="text-center text-muted py-4">Loading classes…</td></tr>';
        emptyState.classList.add('d-none');

        return api('api/faculty-schedule/classes?from=' + r.from + '&to=' + r.to + '&employeeId=' + encodeURIComponent(teacher.id))
            .then(function (data) {
                if (!data.success) throw new Error(data.message || 'Could not load classes.');
                // A week at the edge of the chosen semester: only its days inside the semester.
                classes = s ? data.classes.filter(function (c) {
                    return c.classDate >= s.startDate && c.classDate <= s.endDate;
                }) : data.classes;
                renderClasses();
            })
            .catch(function (error) {
                // The message lives in the day list, so show that even in week view.
                el('weekWrap').classList.add('d-none');
                el('dayWrap').classList.remove('d-none');
                classBody.innerHTML = '';
                emptyState.textContent = error.message || 'Could not load classes. Is the backend running?';
                emptyState.classList.remove('d-none');
            });
    }

    function renderClasses() {
        var week = view === 'week';
        el('weekWrap').classList.toggle('d-none', !week);
        el('dayWrap').classList.toggle('d-none', week);
        if (week) {
            renderWeek();
            return;
        }

        // Cancelled classes stay listed (struck through) so they can be restored.
        var shown = classes;
        if (!shown.length) {
            classBody.innerHTML = '';
            emptyState.textContent = 'No classes in this period.' + (formShown() ? ' Use the Add Class form to plan one.' : '');
            emptyState.classList.remove('d-none');
            return;
        }
        emptyState.classList.add('d-none');

        var html = '';
        var lastDate = null;
        shown.forEach(function (c) {
            if (c.classDate !== lastDate) {
                lastDate = c.classDate;
                html += '<tr class="fm-day-row"><td colspan="3">' + escapeHtml(prettyDate(c.classDate)) + '</td></tr>';
            }
            html +=
                '<tr class="pp-row-clickable' + (c.scheduleStatus === 'Cancelled' ? ' fm-cancelled' : '') + '" tabindex="0" role="button" ' +
                    'data-id="' + c.id + '" aria-label="View class ' + escapeHtml(c.subject) + '">' +
                    '<td>' + time12(c.scheduledStart) + ' – ' + time12(c.scheduledEnd) + '</td>' +
                    '<td><span class="fm-subject">' + escapeHtml(c.subject) + '</span><span class="fm-sub">' + escapeHtml(c.classSection) + '</span></td>' +
                    '<td>' + (c.room ? escapeHtml(c.room) : '<span class="text-muted">—</span>') + '</td>' +
                '</tr>';
        });
        classBody.innerHTML = html;
    }

    // ---------------------------------------------------------------
    // Week view: timetable (js/week-timetable.js)
    // ---------------------------------------------------------------

    function renderWeek() {
        PPWeekTimetable.render(el('weekGrid'), {
            weekStart: range().from,
            items: classes.map(function (c) {
                var cancelled = c.scheduleStatus === 'Cancelled';
                var overlap = c.overlapsWith.length > 0;
                return {
                    id: c.id,
                    date: c.classDate,
                    start: c.scheduledStart,
                    end: c.scheduledEnd,
                    title: c.subject,
                    lines: [c.classSection + (c.room ? ' · ' + c.room : ''), time12(c.scheduledStart) + ' – ' + time12(c.scheduledEnd)],
                    note: cancelled ? 'Cancelled' : overlap ? 'Overlap' : '',
                    variant: cancelled ? 'cancelled' : overlap ? 'overlap' : c.attendanceStatus === 'Approved' ? 'approved' : '',
                    tooltip: c.subject + ' · ' + c.classSection + (c.room ? ' · ' + c.room : '') + ' · ' +
                        time12(c.scheduledStart) + '–' + time12(c.scheduledEnd) +
                        (cancelled ? ' · Cancelled' : '') + (overlap ? ' · Overlap' : '')
                };
            })
        });
    }

    // ---------------------------------------------------------------
    // Class details, history, cancel and restore
    // ---------------------------------------------------------------

    function detailItem(label, value) {
        return '<div><span class="fm-detail-label">' + label + '</span><span class="fm-detail-value">' + value + '</span></div>';
    }

    function openDetail(id) {
        var c = classes.find(function (x) { return x.id === id; });
        if (!c) return;
        current = c;

        var overlapNames = c.overlapsWith.map(function (oid) {
            var o = classes.find(function (x) { return x.id === oid; });
            return o ? escapeHtml(o.subject + ' (' + o.classSection + ') ' + time12(o.scheduledStart) + '–' + time12(o.scheduledEnd)) : 'class #' + oid;
        });

        el('detailTitle').textContent = c.subject + ' — ' + c.classSection;
        el('detailBody').innerHTML =
            '<div class="fm-detail-grid">' +
                detailItem('Faculty', escapeHtml(c.employeeName)) +
                detailItem('Date', escapeHtml(prettyDate(c.classDate))) +
                detailItem('Scheduled', time12(c.scheduledStart) + ' – ' + time12(c.scheduledEnd)) +
                detailItem('Room', c.room ? escapeHtml(c.room) : '—') +
                detailItem('Status', statusCell(c)) +
            '</div>' +
            (c.scheduleStatus === 'Cancelled' && c.statusReason
                ? '<p class="mb-2"><strong>Cancelled:</strong> ' + escapeHtml(c.statusReason) + '</p>' : '') +
            (overlapNames.length
                ? '<ul class="fm-flags mb-2"><li>Overlaps: ' + overlapNames.join('; ') + '. Review whether both classes are correct.</li></ul>' : '') +
            (c.attendanceStatus
                ? '<p class="fm-note">Classroom checks have been recorded in Faculty Teaching Hours, so this class can no longer be cancelled on its own — editing the weekly schedule still applies to it.</p>' : '') +
            '<div class="fm-section-title">Change history</div>' +
            '<ul class="fm-history" id="historyList"><li class="text-muted">Loading…</li></ul>';

        var footer = '<a class="btn btn-pp-outline me-auto" href="teaching-hours.html?employee=' + encodeURIComponent(c.employeeId) + '&date=' + c.classDate + '">' +
            '<i class="bi bi-person-workspace me-1"></i> Teaching Hours</a>';
        if (canManage) {
            if (c.scheduleStatus === 'Cancelled') {
                footer += '<button type="button" class="btn btn-pp-primary" id="restoreBtn"><i class="bi bi-arrow-counterclockwise me-1"></i> Restore</button>';
            } else if (formShown()) {
                if (!c.attendanceStatus) {
                    footer += '<button type="button" class="btn btn-outline-danger" id="cancelBtn">Cancel Class</button>';
                }
                footer += '<button type="button" class="btn btn-pp-primary" id="editBtn"><i class="bi bi-pencil me-1"></i> Edit</button>';
            }
        }
        if (canArchive) {
            footer += '<button type="button" class="btn btn-danger" id="deleteBtn"><i class="bi bi-trash3 me-1"></i> Delete</button>';
        }
        el('detailFooter').innerHTML = footer;

        if (el('editBtn')) el('editBtn').addEventListener('click', function () { detailModal.hide(); startEdit(c); });
        if (el('cancelBtn')) el('cancelBtn').addEventListener('click', function () { detailModal.hide(); openCancel(c); });
        if (el('restoreBtn')) el('restoreBtn').addEventListener('click', function () { restore(c); });
        if (el('deleteBtn')) el('deleteBtn').addEventListener('click', function () { deleteClass(c); });

        detailModal.show();

        api('api/faculty-schedule/classes/' + c.id + '/history').then(function (data) {
            var list = el('historyList');
            if (!list) return;
            if (!data.success || !data.history.length) {
                list.innerHTML = '<li class="text-muted">No history.</li>';
                return;
            }
            list.innerHTML = data.history.map(function (h) {
                return '<li><strong>' + escapeHtml(h.action) + '</strong> — ' + escapeHtml(h.details || '') +
                    '<div class="fm-history-meta">' + escapeHtml(h.changedBy) + ' · ' +
                    escapeHtml(h.changedAt ? h.changedAt.replace('T', ' ').slice(0, 16) : '') + '</div></li>';
            }).join('');
        });
    }

    function openCancel(c) {
        PPValidate.clear(cancelForm);
        cancelForm.reset();
        el('cancelSummary').textContent = c.subject + ' (' + c.classSection + ') on ' +
            prettyDate(c.classDate) + ', ' + time12(c.scheduledStart) + '–' + time12(c.scheduledEnd) + '.';
        cancelModal.show();
    }

    cancelForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!PPValidate.validateForm(cancelForm) || !current) return;
        el('confirmCancelBtn').disabled = true;
        postJson('api/faculty-schedule/classes/' + current.id + '/cancel', { reason: el('cancelReason').value.trim() })
            .then(function (data) {
                el('confirmCancelBtn').disabled = false;
                if (!data.success) {
                    if (!PPValidate.showServerError(cancelForm, data, { reason: 'cancelReason' })) PPToast.error(data.message);
                    return;
                }
                cancelModal.hide();
                PPToast.success('Class cancelled.');
                loadClasses();
            })
            .catch(function () {
                el('confirmCancelBtn').disabled = false;
                PPToast.error('Could not reach the server.');
            });
    });

    function restore(c) {
        postJson('api/faculty-schedule/classes/' + c.id + '/restore').then(function (data) {
            if (!data.success) { PPToast.error(data.message); return; }
            detailModal.hide();
            PPToast.success('Class restored.');
            loadClasses();
        });
    }

    function deleteClass(c) {
        ConfirmModal.show({
            title: 'Delete Class',
            message: 'Permanently delete the whole weekly schedule for ' + escapeHtml(c.subject) + ' (' + escapeHtml(c.classSection) + ')? ' +
                'This removes every occurrence of this class — past and upcoming — along with their change history and any recorded classroom checks, and can\'t be undone.',
            confirmText: 'Delete',
            tone: 'danger'
        }).then(function (confirmed) {
            if (!confirmed) return;
            api('api/faculty-schedule/classes/' + c.id, { method: 'DELETE' }).then(function (data) {
                if (!data.success) { PPToast.error(data.message); return; }
                detailModal.hide();
                PPToast.success((data.deleted || 1) + ' class' + (data.deleted === 1 ? '' : 'es') + ' deleted.');
                loadClasses();
            }).catch(function () { PPToast.error('Could not reach the server.'); });
        });
    }

    // ---------------------------------------------------------------
    // Add / edit form (on the page)
    // ---------------------------------------------------------------

    var SERVER_FIELDS = {
        subject: 'classSubject',
        classSection: 'classSection',
        room: 'classRoom',
        dayOfWeek: 'classDay',
        scheduledStart: 'classStart',
        scheduledEnd: 'classEnd',
        validFrom: 'classValidFrom',
        validUntil: 'classValidUntil'
    };

    function updateRepeatDayLabel() {
        var opt = el('classDay').selectedOptions[0];
        el('repeatDayLabel').textContent = opt ? opt.textContent : '';
    }

    function resetForm() {
        editingId = null;
        classForm.reset();
        PPValidate.clear(classForm);
        el('classFormTitle').textContent = 'Add Class';
        el('cancelEditBtn').classList.add('d-none');
        el('saveClassBtn').innerHTML = '<i class="bi bi-plus-lg me-1"></i> Add Class';
        el('classFormCol').querySelector('.fm-form-card').classList.remove('is-editing');
        var today = anchorDate.value || iso(new Date());
        el('classValidFrom').value = today;
        updateRepeatDayLabel();
    }

    function startEdit(c) {
        api('api/faculty-schedule/classes/' + c.id + '/series').then(function (data) {
            resetForm();
            if (!data.success) { PPToast.error(data.message || 'Could not load this class\'s schedule.'); return; }
            editingId = c.id;
            el('classFormTitle').textContent = 'Edit Class';
            el('cancelEditBtn').classList.remove('d-none');
            el('saveClassBtn').innerHTML = '<i class="bi bi-check-lg me-1"></i> Save Changes';
            el('classFormCol').querySelector('.fm-form-card').classList.add('is-editing');
            el('classSubject').value = c.subject;
            el('classSection').value = c.classSection;
            setRoomValue(c.room || '');
            el('classDay').value = data.dayOfWeek;
            el('classStart').value = c.scheduledStart;
            el('classEnd').value = c.scheduledEnd;
            el('classValidFrom').value = data.validFrom;
            el('classValidUntil').value = data.validUntil;
            updateRepeatDayLabel();
            el('classFormCol').scrollIntoView({ behavior: 'smooth', block: 'start' });
            el('classSubject').focus();
        });
    }

    el('classDay').addEventListener('change', updateRepeatDayLabel);
    el('cancelEditBtn').addEventListener('click', resetForm);

    classForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!teacher || !PPValidate.validateForm(classForm)) return;

        var payload = {
            employeeId: teacher.id,
            subject: el('classSubject').value.trim(),
            classSection: el('classSection').value.trim(),
            room: el('classRoom').value.trim(),
            dayOfWeek: el('classDay').value,
            scheduledStart: el('classStart').value,
            scheduledEnd: el('classEnd').value,
            validFrom: el('classValidFrom').value,
            validUntil: el('classValidUntil').value
        };

        var id = editingId;
        var btn = el('saveClassBtn');
        btn.disabled = true;
        postJson(id ? 'api/faculty-schedule/classes/' + id : 'api/faculty-schedule/classes', payload, id ? 'PUT' : 'POST')
            .then(function (data) {
                btn.disabled = false;
                if (!data.success) {
                    if (!PPValidate.showServerError(classForm, data, SERVER_FIELDS)) PPToast.error(data.message || 'Could not save the class.');
                    return;
                }
                if (id) {
                    var parts = [];
                    if (data.updated) parts.push(data.updated + ' updated');
                    if (data.added) parts.push(data.added + ' added');
                    if (data.removed) parts.push(data.removed + ' removed');
                    PPToast.success('Schedule saved' + (parts.length ? ' (' + parts.join(', ') + ').' : '.'));
                } else {
                    PPToast.success(data.created === 1 ? 'Class added.' : data.created + ' weekly classes added.');
                }
                anchorDate.value = payload.validFrom;
                resetForm();
                loadClasses();
            })
            .catch(function () {
                btn.disabled = false;
                PPToast.error('Could not reach the server.');
            });
    });

    // ---------------------------------------------------------------
    // Navigation: ?employee=F2 opens that faculty member's page
    // ---------------------------------------------------------------

    function openFaculty(employeeId) {
        history.pushState({ employee: employeeId }, '', 'faculty-schedule.html?employee=' + encodeURIComponent(employeeId));
        showFaculty(employeeId);
    }

    function route() {
        var employeeId = new URLSearchParams(window.location.search).get('employee');
        if (employeeId) {
            showFaculty(employeeId);
        } else {
            showList();
        }
    }

    window.addEventListener('popstate', route);

    el('backToList').addEventListener('click', function () {
        if (history.state && history.state.employee) {
            history.back();   // back to the list we came from
        } else {
            history.pushState({}, '', 'faculty-schedule.html');
            showList();
        }
    });

    // ---------------------------------------------------------------
    // Wiring
    // ---------------------------------------------------------------

    el('facultySearch').addEventListener('input', renderFacultyList);
    el('facultyTypeFilter').addEventListener('change', renderFacultyList);

    // The same semester applies to the list and to each faculty member's schedule.
    el('semesterFilter').addEventListener('change', function () {
        setSemester(el('semesterFilter').value);
        el('facultyBody').innerHTML = '<tr><td colspan="4" class="text-center text-muted py-4">Loading faculty…</td></tr>';
        loadTeachers().then(renderFacultyList).catch(function (error) {
            PPToast.error(error.message || 'Could not load faculty.');
        });
    });
    el('semesterFilterSchedule').addEventListener('change', function () {
        setSemester(el('semesterFilterSchedule').value);
        loadClasses();
        loadTeachers().catch(function () { /* the list reloads when shown again */ });
    });

    if (canArchive) {
        el('btnArchiveAllSchedules').classList.remove('d-none');
        el('btnArchiveAllSchedules').addEventListener('click', function () {
            ConfirmModal.show({
                title: 'Archive All Schedules',
                message: 'Archive every scheduled class whose date has already passed? They\'ll be cleared from this list ' +
                    '(and kept, read-only, in Archive) but upcoming classes are not affected.',
                confirmText: 'Archive',
                tone: 'danger'
            }).then(function (confirmed) {
                if (!confirmed) return;
                postJson('api/faculty-schedule/archive-all', {}).then(function (data) {
                    if (!data.success) { PPToast.error(data.message || 'Could not archive schedules.'); return; }
                    PPToast.success(data.archived + ' class' + (data.archived === 1 ? '' : 'es') + ' archived.');
                    loadTeachers().then(renderFacultyList);
                }).catch(function () { PPToast.error('Could not reach the server.'); });
            });
        });
    }

    if (canManage) {
        el('btnImportSchedule').classList.remove('d-none');
    }

    var importModal = new bootstrap.Modal(el('importModal'));
    el('btnImportSchedule').addEventListener('click', function () {
        el('importForm').reset();
        el('importResults').classList.add('d-none');
        el('importErrors').innerHTML = '';
        importModal.show();
    });

    el('downloadTemplateBtn').addEventListener('click', function () {
        var csv = 'Employee ID,Subject,Class/Section,Room,Day of Week,Scheduled Start,Scheduled End,Valid From,Valid Until\n' +
            'F3,Subject 1,BSIT 1A,Room 304,MONDAY,07:00,09:00,2026-11-26,2027-03-18\n';
        var blob = new Blob([csv], { type: 'text/csv' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'faculty-schedule-import-template.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
    });

    el('importForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var fileInput = el('importFile');
        if (!fileInput.files.length) return;
        var data = new FormData();
        data.append('file', fileInput.files[0]);
        var btn = el('importSubmitBtn');
        btn.disabled = true;
        fetch('api/faculty-schedule/import', { method: 'POST', body: data })
            .then(function (r) { return r.json(); })
            .then(function (result) {
                btn.disabled = false;
                if (!result.success) { PPToast.error(result.message || 'Could not import the file.'); return; }
                el('importResults').classList.remove('d-none');
                el('importSummary').textContent = result.imported + ' class series imported, ' + result.failed + ' skipped.';
                el('importErrors').innerHTML = result.errors.map(function (er) {
                    return '<li>Row ' + er.row + ': ' + escapeHtml(er.message) + '</li>';
                }).join('');
                if (result.imported > 0) {
                    PPToast.success(result.imported + ' class series imported.');
                    loadTeachers().then(renderFacultyList);
                } else if (result.failed > 0) {
                    PPToast.error('Nothing was imported — see the list below.');
                }
            })
            .catch(function () {
                btn.disabled = false;
                PPToast.error('Could not reach the server.');
            });
    });

    if (canArchive) {
        el('btnArchiveFacultySchedule').addEventListener('click', function () {
            if (!teacher) return;
            ConfirmModal.show({
                title: 'Archive This Faculty\'s Schedule',
                message: 'Archive every class on ' + escapeHtml(teacher.displayName) + '\'s schedule — past and upcoming alike? ' +
                    'They\'ll be cleared from this view (and kept, read-only, in Archive). Use this once a faculty member has ' +
                    'retired, resigned, or otherwise stopped teaching.',
                confirmText: 'Archive',
                tone: 'danger'
            }).then(function (confirmed) {
                if (!confirmed) return;
                postJson('api/faculty-schedule/archive-employee/' + encodeURIComponent(teacher.id), {}).then(function (data) {
                    if (!data.success) { PPToast.error(data.message || 'Could not archive this schedule.'); return; }
                    PPToast.success(data.archived + ' class' + (data.archived === 1 ? '' : 'es') + ' archived.');
                    loadClasses();
                }).catch(function () { PPToast.error('Could not reach the server.'); });
            });
        });
    }

    el('facultyBody').addEventListener('click', function (e) {
        var row = e.target.closest('tr[data-employee]');
        if (row) openFaculty(row.dataset.employee);
    });
    el('facultyBody').addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-employee]')) {
            e.preventDefault();
            openFaculty(e.target.dataset.employee);
        }
    });

    document.querySelectorAll('.fm-view-toggle [data-view]').forEach(function (btn) {
        btn.addEventListener('click', function () {
            view = btn.dataset.view;
            document.querySelectorAll('.fm-view-toggle [data-view]').forEach(function (b) {
                b.classList.toggle('active', b === btn);
            });
            loadClasses();
        });
    });

    el('prevRange').addEventListener('click', function () {
        anchorDate.value = addDays(anchorDate.value, view === 'day' ? -1 : -7);
        loadClasses();
    });
    el('nextRange').addEventListener('click', function () {
        anchorDate.value = addDays(anchorDate.value, view === 'day' ? 1 : 7);
        loadClasses();
    });
    el('todayBtn').addEventListener('click', function () {
        anchorDate.value = iso(new Date());
        loadClasses();
    });
    anchorDate.addEventListener('change', function () {
        if (anchorDate.value) {
            loadClasses();
        } else if (lastAnchor) {
            // A typed date outside the chosen semester is rejected by the
            // calendar, leaving the box empty: put back the date being shown.
            setAnchor(lastAnchor);
        }
    });

    classBody.addEventListener('click', function (e) {
        var row = e.target.closest('tr[data-id]');
        if (row) openDetail(Number(row.dataset.id));
    });
    classBody.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-id]')) {
            e.preventDefault();
            openDetail(Number(e.target.dataset.id));
        }
    });

    // Classes in the week timetable open the same details.
    el('weekGrid').addEventListener('click', function (e) {
        var block = e.target.closest('[data-id]');
        if (block) openDetail(Number(block.dataset.id));
    });
    el('weekGrid').addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-id]')) {
            e.preventDefault();
            openDetail(Number(e.target.dataset.id));
        }
    });

    anchorDate.value = new URLSearchParams(window.location.search).get('date') || iso(new Date());

    el('facultyBody').innerHTML = '<tr><td colspan="4" class="text-center text-muted py-4">Loading faculty…</td></tr>';
    loadRooms();
    Promise.all([PayrollProLayout.loadStaffTypeLabels(), PayrollProLayout.loadEmployeeTypeOptions(), loadSemesters()]).then(function (results) {
        PayrollProLayout.populateEmployeeTypeSelect(el('facultyTypeFilter'), results[1]);
        return loadTeachers();
    })
        .catch(function (error) {
            PPToast.error(error.message || 'Could not load faculty.');
        })
        .then(route);
})();
