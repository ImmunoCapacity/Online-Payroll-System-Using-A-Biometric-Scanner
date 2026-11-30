/**
 * Maintenance → Semesters (api/semesters) — the school's terms (1st/2nd
 * Semester, Summer) with their dates. One can be marked current: Faculty
 * Schedule's semester filter starts on it. A semester can be added, edited
 * and removed (nothing else depends on it).
 */
(function () {
    'use strict';

    PayrollProLayout.init({
        activeNav: 'maintenance',
        institution: {
            name: 'STI Balayan',
            short: 'STI'
        },
        notifications: true
    });

    function api(url, method, body) {
        return fetch(url, {
            method: method || 'GET',
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined
        }).then(function (r) {
            return r.json().catch(function () {
                return { success: false, message: 'Unexpected response from the server.' };
            });
        });
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }

    function prettyDate(text) {
        var p = text.split('-').map(Number);
        return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
    }

    function todayIso() {
        var d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    function statusBadge(s) {
        var today = todayIso();
        var badges = [];
        if (s.current) badges.push('<span class="pp-badge pp-badge-present">Current</span>');
        if (s.endDate < today) badges.push('<span class="pp-badge pp-badge-absent">Ended</span>');
        else if (s.startDate > today) badges.push('<span class="pp-badge pp-badge-late">Upcoming</span>');
        else if (!s.current) badges.push('<span class="pp-badge pp-badge-late">In progress</span>');
        return badges.join(' ');
    }

    var semesters = [];
    var editId = null;
    var el = function (id) { return document.getElementById(id); };

    function load() {
        return api('api/semesters').then(function (data) {
            if (!data.success) throw new Error(data.message);
            semesters = data.semesters;
            render();
        }).catch(function () {
            el('semestersBody').innerHTML =
                '<tr><td colspan="5" class="text-center text-muted py-4">Could not load semesters from the server.</td></tr>';
        });
    }

    function render() {
        var body = el('semestersBody');
        if (!semesters.length) {
            body.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-4">No semesters yet. Click Add Semester.</td></tr>';
            return;
        }
        body.innerHTML = semesters.map(function (s) {
            return '<tr class="pp-row-clickable" tabindex="0" role="button" data-id="' + s.id + '" aria-label="Edit ' + escapeHtml(s.label) + '">' +
                '<td><strong>' + escapeHtml(s.term) + '</strong></td>' +
                '<td>' + escapeHtml(s.schoolYear.replace('-', '–')) + '</td>' +
                '<td>' + prettyDate(s.startDate) + '</td>' +
                '<td>' + prettyDate(s.endDate) + '</td>' +
                '<td>' + statusBadge(s) + '</td>' +
            '</tr>';
        }).join('');
    }

    /** Sets a date field, through flatpickr when date-picker.js attached one. */
    function setDate(id, value) {
        var input = el(id);
        if (input._flatpickr) input._flatpickr.setDate(value || null, false);
        else input.value = value || '';
    }

    /** Suggests the next school year, e.g. "2026-2027" from today's date (school years start mid-year). */
    function suggestedSchoolYear() {
        var d = new Date();
        var first = d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1;
        return first + '-' + (first + 1);
    }

    function openForm(s) {
        editId = s ? s.id : null;
        el('semesterModalTitle').textContent = s ? 'Edit Semester' : 'Add Semester';
        el('semesterForm').reset();
        el('semesterTerm').value = s ? s.term : '';
        el('semesterSchoolYear').value = s ? s.schoolYear : suggestedSchoolYear();
        setDate('semesterStart', s ? s.startDate : '');
        setDate('semesterEnd', s ? s.endDate : '');
        el('semesterCurrent').checked = s ? !!s.current : !semesters.some(function (x) { return x.current; });
        el('semesterRemoveBtn').classList.toggle('d-none', !s);
        PPValidate.clear(el('semesterForm'));
        bootstrap.Modal.getOrCreateInstance(el('semesterModal')).show();
    }

    el('btnAddSemester').addEventListener('click', function () { openForm(null); });

    el('semestersBody').addEventListener('click', function (e) {
        var row = e.target.closest('tr[data-id]');
        if (row) openForm(semesters.find(function (s) { return s.id === Number(row.dataset.id); }));
    });
    el('semestersBody').addEventListener('keydown', function (e) {
        var row = e.target.closest('tr[data-id]');
        if (row && e.target === row && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            openForm(semesters.find(function (s) { return s.id === Number(row.dataset.id); }));
        }
    });

    el('semesterSchoolYear').ppValidator = function (value) {
        var m = /^(\d{4})\s*[-–]\s*(\d{4})$/.exec(value.trim());
        if (!m || Number(m[2]) !== Number(m[1]) + 1) return 'School year must be two consecutive years, like 2026-2027.';
        return '';
    };

    el('semesterTerm').ppValidator = function (value) {
        var year = el('semesterSchoolYear').value.trim().replace(/\s*[-–]\s*/, '-');
        var taken = semesters.some(function (s) {
            return s.id !== editId && s.term === value && s.schoolYear === year;
        });
        return taken ? value + ' ' + year + ' already exists.' : '';
    };

    el('semesterRemoveBtn').addEventListener('click', function () {
        var s = semesters.find(function (x) { return x.id === editId; });
        if (!s) return;
        ConfirmModal.show({
            title: 'Remove Semester',
            message: 'Remove "' + s.label + '"? Classes in Faculty Schedule are not affected.',
            confirmText: 'Remove',
            tone: 'danger'
        }).then(function (confirmed) {
            if (!confirmed) return;
            api('api/semesters/' + s.id, 'DELETE').then(function (data) {
                if (!data.success) { PPToast.error(data.message); return; }
                bootstrap.Modal.getOrCreateInstance(el('semesterModal')).hide();
                semesters = data.semesters;
                render();
                PPToast.success('"' + s.label + '" removed.');
            }).catch(function () { PPToast.error('Could not reach the server.'); });
        });
    });

    el('semesterForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var form = e.target;
        if (!PPValidate.validateForm(form)) return;
        var payload = {
            term: el('semesterTerm').value,
            schoolYear: el('semesterSchoolYear').value.trim(),
            startDate: el('semesterStart').value,
            endDate: el('semesterEnd').value,
            current: el('semesterCurrent').checked
        };
        api(editId ? 'api/semesters/' + editId : 'api/semesters', editId ? 'PUT' : 'POST', payload)
            .then(function (data) {
                if (!data.success) {
                    if (!PPValidate.showServerError(form, data, {
                        term: 'semesterTerm', schoolYear: 'semesterSchoolYear', startDate: 'semesterStart', endDate: 'semesterEnd'
                    })) PPToast.error(data.message);
                    return;
                }
                bootstrap.Modal.getInstance(el('semesterModal')).hide();
                semesters = data.semesters;
                render();
                PPToast.success(editId ? 'Semester updated.' : payload.term + ' ' + payload.schoolYear + ' added.');
            }).catch(function () { PPToast.error('Could not reach the server.'); });
    });

    load();
})();
