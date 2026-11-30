/**
 * PayrollPro Layout
 * Shared Sidebar + Topbar
 */

(function (global) {

    'use strict';


    // ============================================================
    // ROLE-BASED MENUS
    // Each role sees only the modules it is allowed to use. Keep in
    // step with PAGE_ACCESS in js/auth-guard.js and SystemModule.java.
    //
    //   Payroll Master        Dashboard, Fingerprint Registration, DTR,
    //                         Attendance Recording, Maintenance,
    //                         Benefits Table, Payroll, Reports,
    //                         Employee Record Management
    //   Attendance Monitoring Staff         Dashboard, Fingerprint Registration, DTR,
    //                         Attendance Recording
    //   System Administrator  Utility
    // ============================================================


    // ============================================================
    // SUB-MENUS (always open; see renderSubmenu)
    // ============================================================

    // DTR sections. Manual Entry isn't listed: it's the Attendance
    // Recording menu item.
    var DTR_SUBMENU = {
        groupClass: 'pp-dtr-sidebar-group',
        linkClass: 'pp-dtr-sidebar-link',
        dataKey: 'section',
        hrefFor: function (key) { return 'dtr.html?section=' + key; },
        items: [
            { key: 'biometric', label: 'Biometric Records', icon: 'bi-fingerprint' },
            { key: 'schedule', label: 'Faculty Schedule', icon: 'bi-calendar-week', href: 'faculty-schedule.html' },
            { key: 'teaching', label: 'Faculty Teaching Hours', icon: 'bi-person-workspace', href: 'teaching-hours.html' }
        ]
    };

    // Attendance Monitoring Staff → Maintenance: reference data for Faculty Schedule.
    var STAFF_MAINTENANCE_SUBMENU = {
        groupClass: 'pp-staff-maint-sidebar-group',
        linkClass: 'pp-staff-maint-sidebar-link',
        dataKey: 'maintenance',
        hrefFor: function (key) { return key === 'semesters' ? 'semesters.html' : 'room-maintenance.html'; },
        items: [
            { key: 'rooms', label: 'Rooms', icon: 'bi-door-open', href: 'room-maintenance.html' },
            { key: 'semesters', label: 'Semesters', icon: 'bi-calendar-range', href: 'semesters.html' }
        ]
    };

    // Payroll Processing: computing a cut-off, and corrections paid in a later one.
    var PAYROLL_SUBMENU = {
        groupClass: 'pp-payroll-sidebar-group',
        linkClass: 'pp-payroll-sidebar-link',
        dataKey: 'payroll',
        hrefFor: function (key) { return key === 'adjustment' ? 'payroll-adjustment.html' : key === 'thirteenth' ? 'thirteenth-month.html' : 'payroll-processing.html'; },
        items: [
            { key: 'computation', label: 'Payroll Computation', icon: 'bi-calculator', href: 'payroll-processing.html' },
            { key: 'adjustment', label: 'Payroll Adjustment', icon: 'bi-sliders', href: 'payroll-adjustment.html' },
            { key: 'thirteenth', label: '13th Month Pay', icon: 'bi-gift', href: 'thirteenth-month.html' }
        ]
    };

    var REPORTS_SUBMENU = {
        groupClass: 'pp-reports-sidebar-group',
        linkClass: 'pp-reports-sidebar-link',
        dataKey: 'report',
        hrefFor: function (key) { return 'reports.html?report=' + key; },
        items: [
            { key: 'payroll', label: 'Payroll Report', icon: 'bi-file-earmark-text' },
            { key: 'payslip', label: 'Payslip', icon: 'bi-receipt' },
            { key: 'thirteenth', label: '13th Month Pay', icon: 'bi-calendar-check' },
            { key: 'sss', label: 'SSS Remittance', icon: 'bi-bank' },
            { key: 'philhealth', label: 'PhilHealth Remittance', icon: 'bi-heart-pulse' },
            { key: 'pagibig', label: 'Pag-IBIG Remittance', icon: 'bi-house-door' },
            { key: 'bir', label: 'BIR Remittance', icon: 'bi-journal-text' },
            { key: 'loans', label: 'Loan Report', icon: 'bi-cash-coin' },
            { key: 'leave', label: 'Leave Report', icon: 'bi-calendar2-check' },
            { key: 'employees', label: 'Employee List', icon: 'bi-people' },
            { key: 'attendance', label: 'Attendance Report', icon: 'bi-clock-history', href: 'attendance-reports.html' }
        ]
    };


    // Utility → Archive: archived employees and archived deduction tables.
    var ARCHIVE_SUBMENU = {
        groupClass: 'pp-archive-sidebar-group',
        linkClass: 'pp-archive-sidebar-link',
        dataKey: 'archive',
        hrefFor: function (key) { return 'archive.html?view=' + key; },
        items: [
            { key: 'employees', label: 'Employee', icon: 'bi-people' },
            { key: 'schedules', label: 'Faculty Schedules', icon: 'bi-calendar-week' },
            { key: 'bir', label: 'BIR Table', icon: 'bi-journal-text' },
            { key: 'pagibig', label: 'Pag-IBIG Table', icon: 'bi-house-door' },
            { key: 'sss', label: 'SSS Table', icon: 'bi-bank' },
            { key: 'philhealth', label: 'PhilHealth Table', icon: 'bi-heart-pulse' }
        ]
    };


    // ============================================================
    // PAYROLL MASTER NAVIGATION
    // ============================================================

    var NAV_ITEMS = [

        {
            id: 'dashboard',
            label: 'Dashboard',
            icon: 'bi-speedometer2',
            href: 'dashboard.html'
        },

        {
            id: 'employees',
            label: 'Employee Records',
            icon: 'bi-people',
            href: 'employee-records.html'
        },

        {
            id: 'payroll',
            label: 'Payroll Processing',
            icon: 'bi-cash-stack',
            href: 'payroll-processing.html',
            submenu: PAYROLL_SUBMENU
        },

        {
            id: 'leave',
            label: 'Leave Management',
            icon: 'bi-calendar-check',
            href: 'leave-application.html'
        },

        {
            id: 'loans',
            label: 'Loan Management',
            icon: 'bi-bank',
            href: 'leave-loan-approval.html'
        },

        {
            id: 'reports',
            label: 'Reports',
            icon: 'bi-file-earmark-bar-graph',
            href: 'reports.html',
            submenu: REPORTS_SUBMENU
        },

        {
            id: 'maintenance',
            label: 'Maintenance',
            icon: 'bi-sliders',
            href: 'maintenance.html'
        }

    ];


    // ============================================================
    // SYSTEM ADMINISTRATOR NAVIGATION (Utility module only)
    // ============================================================

    var SYSTEM_ADMIN_NAV_ITEMS = [

        {
            id: 'dashboard',
            label: 'Dashboard',
            icon: 'bi-speedometer2',
            href: 'system-admin.html'
        },

        {
            id: 'users',
            label: 'User Management',
            icon: 'bi-person-gear',
            href: 'user-management.html'
        },

        {
            id: 'biometric',
            label: 'Biometric Device',
            icon: 'bi-hdd-network',
            href: 'biometric-devices.html'
        },

        {
            id: 'audit',
            label: 'Audit Trail',
            icon: 'bi-journal-text',
            href: 'audit-trail.html'
        },

        {
            id: 'archive',
            label: 'Archive',
            icon: 'bi-archive',
            href: 'archive.html',
            submenu: ARCHIVE_SUBMENU
        },

        {
            id: 'backup',
            label: 'Backup & Restore',
            icon: 'bi-database-check',
            href: 'backup-restore.html'
        }

    ];


    // ============================================================
    // PAYROLL STAFF NAVIGATION
    // ============================================================

    var ATTENDANCE_MONITORING_STAFF_NAV_ITEMS = [

        {
            id: 'dashboard',
            label: 'Dashboard',
            icon: 'bi-speedometer2',
            href: 'attendance-monitoring-staff.html'
        },

        {
            id: 'fingerprint',
            label: 'Fingerprint Registration',
            icon: 'bi-fingerprint',
            href: 'fingerprint-registration.html'
        },

        {
            id: 'dtr',
            label: 'Daily Time Record',
            icon: 'bi-clock-history',
            href: 'dtr.html',
            submenu: DTR_SUBMENU
        },

        {
            id: 'attendance-recording',
            label: 'Attendance Recording',
            icon: 'bi-pencil-square',
            href: 'dtr.html?section=manual'
        },

        {
            id: 'maintenance',
            label: 'Maintenance',
            icon: 'bi-sliders',
            href: 'room-maintenance.html',
            submenu: STAFF_MAINTENANCE_SUBMENU
        },

        {
            id: 'archive',
            label: 'Archive',
            icon: 'bi-archive',
            href: 'archive.html?view=schedules'
        }

    ];


    // ============================================================
    // DEFAULTS
    // ============================================================

    var DEFAULTS = {

        activeNav: 'dashboard',

        navMode: 'master',

        brandHref: 'dashboard.html',

        user: {
            name: 'User',
            role: 'Staff',
            initials: 'U'
        },

        institution: {
            name: 'Academic Institution',
            short: 'AI'
        },

        notifications: true

    };


    // ============================================================
    // ROLE -> NAV MODE
    // ============================================================

   var ROLE_TO_NAVMODE = {

    'System Administrator': 'admin',

    'Payroll Master': 'master',

    'Attendance Monitoring Staff': 'payrollStaff'

};


    // ============================================================
    // GET NAVIGATION
    // ============================================================

    function getNavItems(navMode) {

    if (navMode === 'admin') {

        return SYSTEM_ADMIN_NAV_ITEMS;

    }

    if (navMode === 'payrollStaff') {

        return ATTENDANCE_MONITORING_STAFF_NAV_ITEMS;

    }

    // Default = Payroll Master

    return NAV_ITEMS;

}


    // ============================================================
    // RENDER SIDEBAR
    // ============================================================

    // A nav item's sub-menu, always rendered open on every page so it
    // doesn't collapse when the user moves to another page. The page that
    // owns it (dtr.js, reports.js) highlights the current entry.
    function renderSubmenu(item) {

        if (!item.submenu) {
            return '';
        }

        var menu = item.submenu;

        return (
            '<div class="pp-sidebar-group ' + menu.groupClass + ' is-open">' +
                menu.items.map(function (sub) {
                    var href = sub.href || menu.hrefFor(sub.key);
                    // Entries with their own page (e.g. Attendance Report) are
                    // highlighted here; the rest by the page that owns the menu.
                    var onOwnPage = sub.href && global.location.pathname.endsWith('/' + sub.href);
                    return (
                        '<a href="' + href + '"' +
                        ' class="pp-sidebar-sublink ' + menu.linkClass + (onOwnPage ? ' active' : '') + '"' +
                        ' data-' + menu.dataKey + '="' + sub.key + '"' +
                        (sub.href ? ' data-external="1"' : '') +
                        '>' +
                            '<i class="bi ' + sub.icon + '"></i>' +
                            '<span>' + sub.label + '</span>' +
                        '</a>'
                    );
                }).join('') +
            '</div>'
        );

    }


    // Every menu link loads a new page, which would put the sidebar back at
    // the top. Its scroll position is remembered for this tab and restored,
    // so e.g. clicking Attendance Report (low in the menu) keeps it in view.
    function keepSidebarScroll() {

        var nav = document.querySelector('.pp-sidebar-nav');

        if (!nav) {
            return;
        }

        var saved = null;

        try {
            saved = sessionStorage.getItem('ppSidebarScroll');
        } catch (error) {
            // storage blocked — fall back to showing the current item
        }

        // Opened directly (or in a new tab): no saved position, so scroll the
        // current item into view instead.
        var current = saved === null
            && (nav.querySelector('.pp-sidebar-sublink.active') || nav.querySelector('.pp-sidebar-link.active'));

        if (saved !== null) {
            nav.scrollTop = Number(saved) || 0;
        } else if (current) {
            var top = current.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop;
            if (top < nav.scrollTop || top + current.offsetHeight > nav.scrollTop + nav.clientHeight) {
                nav.scrollTop = top - nav.clientHeight / 2 + current.offsetHeight / 2;
            }
        }

        function save() {
            try {
                sessionStorage.setItem('ppSidebarScroll', String(nav.scrollTop));
            } catch (error) {
                // ignore
            }
        }

        nav.addEventListener('scroll', save, { passive: true });
        global.addEventListener('pagehide', save);

    }


    function renderSidebar(activeNav, navMode, brandHref) {

        var items = getNavItems(navMode);


        var links = items.map(function (item) {

            var active =
                item.id === activeNav
                    ? ' active'
                    : '';


            var current =
                item.id === activeNav
                    ? ' aria-current="page"'
                    : '';


            return (

                '<a href="' + item.href + '"' +
                ' class="pp-sidebar-link' + active + '"' +
                current +
                ' title="' + item.label + '"' +
                '>' +

                    '<i class="bi ' + item.icon + '"></i>' +

                    '<span>' +
                        item.label +
                    '</span>' +

                '</a>' +

                renderSubmenu(item)

            );

        }).join('');


        return (

            '<aside class="pp-sidebar" id="ppSidebar" aria-label="Main navigation">' +

                '<button type="button" class="pp-sidebar-collapse-btn" id="ppSidebarCollapseBtn" aria-label="Collapse sidebar">' +
                    '<i class="bi bi-chevron-left"></i>' +
                '</button>' +

                '<a href="' + brandHref + '" class="pp-sidebar-brand">' +

                    '<div class="pp-sidebar-logo" aria-hidden="true">' +
                        '<img src="sti_logo.png" alt="" class="pp-logo-img">' +
                    '</div>' +

                    '<div class="pp-sidebar-brand-text">' +
                        '<span>Payroll System</span>' +
                    '</div>' +

                '</a>' +

                '<nav class="pp-sidebar-nav">' +

                    links +

                '</nav>' +

                '<div class="pp-sidebar-footer">' +
                    'Online Payroll System<br>' +
                    'Using a Biometric Scanner' +
                '</div>' +

            '</aside>' +

            '<div class="pp-sidebar-overlay" id="ppSidebarOverlay" aria-hidden="true"></div>'

        );

    }


    // ============================================================
    // RENDER TOPBAR
    // ============================================================

    function renderTopbar(config) {

        var user = config.user;

        var inst = config.institution;


        // Shown by bindNotifications() when there is something not yet seen.
        var notifDot = '<span class="pp-notif-dot d-none" id="ppNotifDot" aria-hidden="true"></span>';


        return (

            '<header class="pp-topbar">' +

                '<div class="d-flex align-items-center gap-2 min-width-0">' +

                    '<button type="button" ' +
                            'class="pp-sidebar-toggle" ' +
                            'id="ppSidebarToggle" ' +
                            'aria-label="Open navigation menu">' +

                        '<i class="bi bi-list"></i>' +

                    '</button>' +

                    '<div class="pp-topbar-institution">' +

                        '<div class="pp-topbar-inst-logo" aria-hidden="true">' +
                            '<img src="sti_logo.png" alt="" class="pp-logo-img">' +
                        '</div>' +

                        '<span class="pp-topbar-inst-name">' +
                            inst.name +
                        '</span>' +

                    '</div>' +

                '</div>' +

                '<div class="pp-topbar-actions">' +

                    // Hidden for now — dark mode isn't visually consistent across every
                    // page yet. Drop the inline style to bring the button back.
                    '<button type="button" ' +
                            'class="pp-topbar-btn" ' +
                            'id="ppThemeToggle" ' +
                            'style="display:none" ' +
                            'aria-label="Switch to dark mode" ' +
                            'aria-pressed="false">' +

                        '<i class="bi bi-moon-stars" id="ppThemeToggleIcon"></i>' +

                    '</button>' +

                    '<div class="pp-notif-wrapper">' +

                        '<button type="button" ' +
                                'class="pp-topbar-btn" ' +
                                'id="ppNotifButton" ' +
                                'aria-label="Notifications" ' +
                                'aria-expanded="false">' +

                            '<i class="bi bi-bell"></i>' +

                            notifDot +

                        '</button>' +

                        '<div class="pp-notif-panel" id="ppNotifPanel" role="dialog" aria-label="Notifications">' +
                            '<div class="pp-notif-head">Notifications</div>' +
                            '<div class="pp-notif-list" id="ppNotifList">' +
                                '<div class="pp-notif-empty">Loading…</div>' +
                            '</div>' +
                        '</div>' +

                    '</div>' +

                    '<div class="pp-topbar-user-wrapper">' +

                        '<button type="button" ' +
                                'class="pp-topbar-user" ' +
                                'id="ppUserMenuButton" ' +
                                'aria-expanded="false">' +

                            '<div class="pp-topbar-user-info">' +

                                '<div class="pp-topbar-user-name">' +
                                    user.name +
                                '</div>' +

                                '<div class="pp-topbar-user-role">' +
                                    user.role +
                                '</div>' +

                            '</div>' +

                            '<div class="pp-topbar-avatar" aria-hidden="true">' +

                                user.initials +

                            '</div>' +

                        '</button>' +

                        '<div class="pp-user-dropdown" id="ppUserDropdown">' +

                            '<div class="pp-user-dropdown-header">' +

                                '<div class="pp-user-dropdown-name">' +
                                    user.name +
                                '</div>' +

                                '<div class="pp-user-dropdown-role">' +
                                    user.role +
                                '</div>' +

                            '</div>' +

                            '<div class="pp-user-dropdown-divider"></div>' +

                            '<button type="button" class="pp-user-dropdown-item" id="ppOpenProfile">' +

                                '<i class="bi bi-person"></i>' +

                                '<span>Profile</span>' +

                            '</button>' +

                            '<button type="button" class="pp-user-dropdown-item" id="ppOpenSettings">' +

                                '<i class="bi bi-gear"></i>' +

                                '<span>Settings</span>' +

                            '</button>' +

                            '<div class="pp-user-dropdown-divider"></div>' +

                            '<button type="button" ' +
                                    'class="pp-user-dropdown-item pp-logout-button" ' +
                                    'id="ppLogoutBtn">' +

                                '<i class="bi bi-box-arrow-right"></i>' +

                                '<span>Logout</span>' +

                            '</button>' +

                        '</div>' +

                    '</div>' +

                '</div>' +

            '</header>'

        );

    }


    // ============================================================
    // SIDEBAR TOGGLE
    // ============================================================

    function bindSidebarToggle() {

        var sidebar =
            document.getElementById('ppSidebar');

        var overlay =
            document.getElementById('ppSidebarOverlay');

        var toggle =
            document.getElementById('ppSidebarToggle');


        if (!sidebar || !toggle) {

            return;

        }


        function openSidebar() {

            sidebar.classList.add('open');

            if (overlay) {

                overlay.classList.add('show');

            }

            document.body.style.overflow = 'hidden';

        }


        function closeSidebar() {

            sidebar.classList.remove('open');

            if (overlay) {

                overlay.classList.remove('show');

            }

            document.body.style.overflow = '';

        }


        toggle.addEventListener('click', function () {

            if (sidebar.classList.contains('open')) {

                closeSidebar();

            } else {

                openSidebar();

            }

        });


        if (overlay) {

            overlay.addEventListener(
                'click',
                closeSidebar
            );

        }


        sidebar
            .querySelectorAll('.pp-sidebar-link')
            .forEach(function (link) {

                link.addEventListener('click', function () {

                    if (window.innerWidth < 992) {

                        closeSidebar();

                    }

                });

            });


        window.addEventListener('resize', function () {

            if (window.innerWidth >= 992) {

                closeSidebar();

            }

        });

    }


    // ============================================================
    // USER MENU
    // ============================================================

    // ============================================================
    // DARK MODE TOGGLE
    // auth-guard.js applies the saved preference before first paint;
    // this just wires the button up to flip it and keep it in sync.
    // ============================================================

    function bindThemeToggle() {

        var button = document.getElementById('ppThemeToggle');
        var icon = document.getElementById('ppThemeToggleIcon');

        if (!button) {
            return;
        }

        function isDark() {
            return document.documentElement.getAttribute('data-theme') === 'dark';
        }

        function applyState() {
            var dark = isDark();
            if (icon) icon.className = 'bi ' + (dark ? 'bi-sun' : 'bi-moon-stars');
            button.setAttribute('aria-pressed', dark ? 'true' : 'false');
            button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
        }

        button.addEventListener('click', function () {
            var dark = !isDark();
            document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
            try { localStorage.setItem('ppTheme', dark ? 'dark' : 'light'); } catch (e) { /* storage unavailable */ }
            applyState();
        });

        applyState();
    }

    // ============================================================
    // NOTIFICATIONS (api/notifications)
    // Things waiting for this user, refreshed every minute. The red dot
    // shows items not seen yet (ids kept in localStorage); opening the
    // panel marks them seen. Settings → "Enable notifications" off hides
    // the dot, but the list still opens.
    // ============================================================

    function bindNotifications() {

        var button = document.getElementById('ppNotifButton');
        var panel = document.getElementById('ppNotifPanel');
        var list = document.getElementById('ppNotifList');
        var dot = document.getElementById('ppNotifDot');
        var items = [];

        if (!button || !panel) {
            return;
        }

        function escapeHtml(value) {
            return String(value == null ? '' : value)
                .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
        }

        function seenIds() {
            try { return JSON.parse(localStorage.getItem('ppNotifSeen') || '[]'); } catch (e) { return []; }
        }

        function dotEnabled() {
            try { return JSON.parse(localStorage.getItem('ppSettings') || '{}').notifications !== false; } catch (e) { return true; }
        }

        function render() {
            var seen = seenIds();
            var unseen = items.filter(function (n) { return seen.indexOf(n.id) === -1; });
            if (dot) dot.classList.toggle('d-none', !unseen.length || !dotEnabled());
            button.setAttribute('aria-label', 'Notifications' + (unseen.length ? ' (' + unseen.length + ' new)' : ''));

            list.innerHTML = items.length
                ? items.map(function (n) {
                    var tag = n.href ? 'a' : 'div';
                    return '<' + tag + ' class="pp-notif-item pp-notif-' + escapeHtml(n.level) +
                        (seen.indexOf(n.id) === -1 ? ' is-new' : '') + '"' +
                        (n.href ? ' href="' + escapeHtml(n.href) + '"' : '') + '>' +
                        '<span class="pp-notif-icon"><i class="bi ' + escapeHtml(n.icon) + '"></i></span>' +
                        '<span class="pp-notif-body">' +
                            '<span class="pp-notif-title">' + escapeHtml(n.title) + '</span>' +
                            '<span class="pp-notif-text">' + escapeHtml(n.text) + '</span>' +
                        '</span>' +
                    '</' + tag + '>';
                }).join('')
                : '<div class="pp-notif-empty"><i class="bi bi-check2-circle"></i> You\'re all caught up.</div>';
        }

        function load(quiet) {
            fetch('api/notifications')
                .then(function (r) { return r.json(); })
                .then(function (data) {
                    if (!data.success) throw new Error(data.message);
                    items = data.notifications || [];
                    render();
                    popNewEmails(quiet === true);
                })
                .catch(function () {
                    if (!items.length) {
                        list.innerHTML = '<div class="pp-notif-empty">Notifications aren\'t available right now.</div>';
                    }
                });
        }

        // A new email notification (payslips, fingerprint notice, reset code) also
        // pops up once as a toast; the ids already shown are kept in localStorage.
        function popNewEmails(quiet) {
            var popped;
            try { popped = JSON.parse(localStorage.getItem('ppNotifPopped') || '[]'); } catch (e) { popped = []; }
            var seen = seenIds();
            var fresh = items.filter(function (n) {
                return n.id.indexOf('email-') === 0 && popped.indexOf(n.id) === -1 && seen.indexOf(n.id) === -1;
            });
            if (!fresh.length) return;
            if (!quiet && window.PPToast && dotEnabled()) fresh.slice(0, 3).forEach(function (n) {
                if (n.level === 'danger') PPToast.error(n.title + ': ' + n.text);
                else PPToast.email(n.title + ': ' + n.text);
            });
            try {
                var current = items.map(function (n) { return n.id; });
                localStorage.setItem('ppNotifPopped', JSON.stringify(popped.filter(function (id) {
                    return current.indexOf(id) > -1;
                }).concat(fresh.map(function (n) { return n.id; }))));
            } catch (e) {
                // storage unavailable: it may pop up again on the next page
            }
        }

        function markSeen() {
            try {
                // Only current ids are kept, so the list never grows.
                localStorage.setItem('ppNotifSeen', JSON.stringify(items.map(function (n) { return n.id; })));
            } catch (e) {
                // storage unavailable: the dot just stays
            }
            if (dot) dot.classList.add('d-none');
        }

        function close() {
            if (!panel.classList.contains('show')) return;
            panel.classList.remove('show');
            button.setAttribute('aria-expanded', 'false');
            markSeen();
            render();
        }

        button.addEventListener('click', function (event) {
            event.stopPropagation();
            if (panel.classList.contains('show')) {
                close();
                return;
            }
            var userDropdown = document.getElementById('ppUserDropdown');
            if (userDropdown) userDropdown.classList.remove('show');
            panel.classList.add('show');
            button.setAttribute('aria-expanded', 'true');
            load();
        });

        panel.addEventListener('click', function (event) { event.stopPropagation(); });
        document.addEventListener('click', close);
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') close();
        });

        load();
        setInterval(function () { if (!document.hidden) load(); }, 30000);
        // Pages that just sent an email ask for the bell to refresh at once.
        // (quiet: that page already showed its own message, so no second pop-up.)
        window.addEventListener('pp:notifications-refresh', function () { load(true); });
    }

    function bindUserMenu() {

        var userButton =
            document.getElementById('ppUserMenuButton');

        var dropdown =
            document.getElementById('ppUserDropdown');

        var logoutButton =
            document.getElementById('ppLogoutBtn');


        if (!userButton || !dropdown) {

            return;

        }


        userButton.addEventListener(
            'click',
            function (event) {

                event.stopPropagation();


                var isOpen =
                    dropdown.classList.contains('show');


                if (isOpen) {

                    dropdown.classList.remove('show');

                    userButton.setAttribute(
                        'aria-expanded',
                        'false'
                    );

                } else {

                    // Only one top-bar panel open at a time.
                    var notifPanel = document.getElementById('ppNotifPanel');
                    if (notifPanel && notifPanel.classList.contains('show')) {
                        document.getElementById('ppNotifButton').click();
                    }

                    dropdown.classList.add('show');

                    userButton.setAttribute(
                        'aria-expanded',
                        'true'
                    );

                }

            }
        );


        document.addEventListener(
            'click',
            function () {

                dropdown.classList.remove('show');

                userButton.setAttribute(
                    'aria-expanded',
                    'false'
                );

            }
        );


        dropdown.addEventListener(
            'click',
            function (event) {

                event.stopPropagation();

            }
        );


        if (logoutButton) {

            logoutButton.addEventListener(
                'click',
                function () {

                    fetch('api/auth/logout', { method: 'POST' }).catch(function () {
                        // Best-effort — still clear local state and redirect even if
                        // the backend is unreachable.
                    });

                    try {

                        localStorage.removeItem(
                            'ppAuthenticated'
                        );

                        localStorage.removeItem(
                            'ppUser'
                        );

                    } catch (error) {

                        console.warn(
                            'Could not clear login state:',
                            error
                        );

                    }


                    window.location.replace(
                        'index.html'
                    );

                }
            );

        }

    }


    // ============================================================
    // STORED USER
    // ============================================================

    function getStoredUser() {

        try {

            var stored =
                localStorage.getItem('ppUser');


            if (stored) {

                return JSON.parse(stored);

            }

        } catch (error) {

            console.warn(
                'Could not read stored user:',
                error
            );

        }


        return null;

    }


    function bindSidebarCollapse() {

        var btn = document.getElementById('ppSidebarCollapseBtn');
        if (!btn) return;

        function updateAriaLabel() {
            var collapsed = document.body.classList.contains('pp-sidebar-collapsed');
            btn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
            btn.title = (collapsed ? 'Expand sidebar' : 'Collapse sidebar') + ' (Ctrl+B)';
        }

        updateAriaLabel();

        btn.addEventListener('click', function () {
            var collapsed = document.body.classList.toggle('pp-sidebar-collapsed');
            updateAriaLabel();
            try {
                localStorage.setItem('ppSidebarCollapsed', String(collapsed));
            } catch (error) {
                // ignore — collapse still works for this page view
            }
        });

        bindSidebarShortcut(btn);
    }


    /**
     * Ctrl+B (Cmd+B on a Mac) shows / hides the sidebar: on wide screens it
     * collapses or expands it (same as the collapse button), on small
     * screens it opens or closes the slide-in menu. Tab keeps its usual job
     * of moving between fields and buttons. Ignored while a dialog is open.
     */
    function bindSidebarShortcut(collapseBtn) {

        function dialogOpen() {
            return !!document.querySelector('.modal.show, .offcanvas.show');
        }

        document.addEventListener('keydown', function (event) {
            var isB = event.key === 'b' || event.key === 'B';
            if (!isB || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) {
                return;
            }
            if (dialogOpen() || (event.target && event.target.isContentEditable)) {
                return;
            }
            event.preventDefault();

            var mobileToggle = document.getElementById('ppSidebarToggle');
            if (window.innerWidth < 992 && mobileToggle) {
                mobileToggle.click();
            } else {
                collapseBtn.click();
            }
        });
    }


    // ============================================================
    // PROFILE / SETTINGS MODALS
    // ============================================================

    function ensureAccountModals(config) {

        if (document.getElementById('ppProfileModal')) {
            return;
        }

        var user = config.user;
        var wrapper = document.createElement('div');

        wrapper.innerHTML =

            '<div class="modal fade pp-modal" id="ppProfileModal" tabindex="-1" aria-hidden="true">' +
                '<div class="modal-dialog modal-dialog-centered">' +
                    '<div class="modal-content">' +
                        '<div class="modal-header">' +
                            '<h2 class="modal-title"><i class="bi bi-person me-2"></i>Profile</h2>' +
                            '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>' +
                        '</div>' +
                        '<div class="modal-body">' +
                            '<div class="mb-3">' +
                                '<label class="pp-form-label">Name</label>' +
                                '<input type="text" class="form-control pp-form-control" value="' + user.name + '" disabled>' +
                            '</div>' +
                            '<div class="mb-3">' +
                                '<label class="pp-form-label">Role</label>' +
                                '<input type="text" class="form-control pp-form-control" value="' + user.role + '" disabled>' +
                            '</div>' +
                            '<div class="mb-0">' +
                                '<label class="pp-form-label">Institution</label>' +
                                '<input type="text" class="form-control pp-form-control" value="' + config.institution.name + '" disabled>' +
                            '</div>' +
                            '<p class="pp-form-note mt-3 mb-0">Profile details are managed by your System Administrator and cannot be edited here.</p>' +
                        '</div>' +
                        '<div class="modal-footer">' +
                            '<button type="button" class="btn btn-pp-outline" data-bs-dismiss="modal">Close</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>' +

            '<div class="modal fade pp-modal" id="ppSettingsModal" tabindex="-1" aria-hidden="true">' +
                '<div class="modal-dialog modal-dialog-centered">' +
                    '<div class="modal-content">' +
                        '<div class="modal-header">' +
                            '<h2 class="modal-title"><i class="bi bi-gear me-2"></i>Settings</h2>' +
                            '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>' +
                        '</div>' +
                        '<div class="modal-body">' +
                            '<div class="form-check form-switch mb-3">' +
                                '<input class="form-check-input" type="checkbox" role="switch" id="ppSettingNotifications">' +
                                '<label class="form-check-label" for="ppSettingNotifications">Enable notifications</label>' +
                            '</div>' +
                            '<div class="form-check form-switch mb-0">' +
                                '<input class="form-check-input" type="checkbox" role="switch" id="ppSettingCompactSidebar">' +
                                '<label class="form-check-label" for="ppSettingCompactSidebar">Always collapse sidebar on load</label>' +
                            '</div>' +
                        '</div>' +
                        '<div class="modal-footer">' +
                            '<button type="button" class="btn btn-pp-outline" data-bs-dismiss="modal">Cancel</button>' +
                            '<button type="button" class="btn btn-pp-primary" id="ppSettingsSave">Save Changes</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';

        while (wrapper.firstChild) {
            document.body.appendChild(wrapper.firstChild);
        }
    }

    function bindAccountModals(config) {

        ensureAccountModals(config);

        var profileBtn = document.getElementById('ppOpenProfile');
        var settingsBtn = document.getElementById('ppOpenSettings');
        var profileModalEl = document.getElementById('ppProfileModal');
        var settingsModalEl = document.getElementById('ppSettingsModal');

        if (!profileModalEl || !settingsModalEl) {
            return;
        }

        var profileModal = bootstrap.Modal.getOrCreateInstance(profileModalEl);
        var settingsModal = bootstrap.Modal.getOrCreateInstance(settingsModalEl);

        if (profileBtn) {
            profileBtn.addEventListener('click', function () {
                profileModal.show();
            });
        }

        if (settingsBtn) {
            settingsBtn.addEventListener('click', function () {
                try {
                    var saved = JSON.parse(localStorage.getItem('ppSettings') || '{}');
                    document.getElementById('ppSettingNotifications').checked = saved.notifications !== false;
                    document.getElementById('ppSettingCompactSidebar').checked = !!saved.compactSidebar;
                } catch (error) {
                    // ignore — defaults already set in markup
                }
                settingsModal.show();
            });
        }

        var saveBtn = document.getElementById('ppSettingsSave');
        if (saveBtn) {
            saveBtn.addEventListener('click', function () {
                var settings = {
                    notifications: document.getElementById('ppSettingNotifications').checked,
                    compactSidebar: document.getElementById('ppSettingCompactSidebar').checked
                };
                try {
                    localStorage.setItem('ppSettings', JSON.stringify(settings));
                    // This becomes the explicit sidebar state from now on,
                    // taking effect immediately rather than only on next load.
                    localStorage.setItem('ppSidebarCollapsed', String(settings.compactSidebar));
                    document.body.classList.toggle('pp-sidebar-collapsed', settings.compactSidebar);
                    var collapseBtn = document.getElementById('ppSidebarCollapseBtn');
                    if (collapseBtn) {
                        collapseBtn.setAttribute('aria-label', settings.compactSidebar ? 'Expand sidebar' : 'Collapse sidebar');
                    }
                } catch (error) {
                    console.warn('[PayrollProLayout] Could not save settings:', error);
                }
                settingsModal.hide();
                if (global.PPToast) {
                    global.PPToast.success('Settings saved.');
                }
            });
        }
    }


    // ============================================================
    // INITIALIZE
    // ============================================================

    // Number fields have no up/down arrows (css/payrollpro.css); also stop the
    // mouse wheel from silently changing a focused number while scrolling.
    global.document.addEventListener('wheel', function (event) {
        var target = event.target;
        if (target && target.type === 'number' && target === global.document.activeElement) {
            target.blur();
        }
    }, { passive: true });


    function init(options) {

        try {

            // Apply sidebar collapsed state as early as possible, before any
            // markup is injected, to avoid a flash of the expanded sidebar.
            (function applyInitialSidebarState() {
                try {
                    var explicit = localStorage.getItem('ppSidebarCollapsed');
                    var collapsed;
                    if (explicit !== null) {
                        collapsed = explicit === 'true';
                    } else {
                        var settings = JSON.parse(localStorage.getItem('ppSettings') || '{}');
                        collapsed = !!settings.compactSidebar;
                    }
                    document.body.classList.toggle('pp-sidebar-collapsed', collapsed);
                } catch (error) {
                    // ignore — sidebar just stays expanded
                }
            })();

            var config = {

                activeNav: DEFAULTS.activeNav,

                navMode: DEFAULTS.navMode,

                brandHref: DEFAULTS.brandHref,

                user: Object.assign(
                    {},
                    DEFAULTS.user
                ),

                institution: Object.assign(
                    {},
                    DEFAULTS.institution
                ),

                notifications:
                    DEFAULTS.notifications

            };


            if (options) {

                if (options.activeNav !== undefined) {

                    config.activeNav =
                        options.activeNav;

                }

                if (options.navMode !== undefined) {

                    config.navMode =
                        options.navMode;

                }

                if (options.brandHref !== undefined) {

                    config.brandHref =
                        options.brandHref;

                }

                if (options.notifications !== undefined) {

                    config.notifications =
                        options.notifications;

                }

                if (options.user) {

                    config.user = Object.assign(
                        {},
                        config.user,
                        options.user
                    );

                }

                if (options.institution) {

                    config.institution = Object.assign(
                        {},
                        config.institution,
                        options.institution
                    );

                }

            }


            var storedUser =
                getStoredUser();


            if (storedUser) {

                config.user = Object.assign(
                    {},
                    config.user,
                    storedUser
                );

            }


            // The logged-in user's role always decides the menu, even if
            // the page passed its own navMode — so nobody is shown
            // modules their role can't use.
            if (
                storedUser &&
                storedUser.role
            ) {

                var derivedNavMode =
                    ROLE_TO_NAVMODE[storedUser.role];


                if (derivedNavMode) {

                    config.navMode =
                        derivedNavMode;

                } else {

                    console.warn(
                        '[PayrollProLayout] Unrecognized role:',
                        storedUser.role
                    );

                }

            }


            // ====================================================
            // BRAND LINK
            // ====================================================

            if (config.navMode === 'admin') {

                config.brandHref =
                    'system-admin.html';

            } else if (config.navMode === 'payrollStaff') {

                config.brandHref =
                    'attendance-monitoring-staff.html';

            } else {

                config.brandHref =
                    'dashboard.html';

            }


            // ====================================================
            // SIDEBAR
            // ====================================================

            var sidebarMount =
                document.getElementById(
                    'pp-sidebar-mount'
                );


            if (sidebarMount) {

                sidebarMount.innerHTML =
                    renderSidebar(
                        config.activeNav,
                        config.navMode,
                        config.brandHref
                    );

                keepSidebarScroll();

            }


            // ====================================================
            // TOPBAR
            // ====================================================

            var topbarMount =
                document.getElementById(
                    'pp-topbar-mount'
                );


            if (topbarMount) {

                topbarMount.innerHTML =
                    renderTopbar(config);

            }


            bindSidebarToggle();

            bindSidebarCollapse();

            bindUserMenu();
            bindNotifications();
            bindThemeToggle();

            bindAccountModals(config);


            return config;

        } catch (error) {

            console.error(
                '[PayrollProLayout] init() failed:',
                error
            );

            return null;

        }

    }


    // ============================================================
    // STAFF TYPE LABELS — the display name of Faculty/Admin/Faculty-Admin,
    // renamable in Maintenance → Employee Types (api/employee-types/labels).
    // The underlying type itself (which table, pay rules) never changes;
    // only what it's called is renamable. Every page that shows an
    // employee's department/type should look it up through staffTypeLabel()
    // instead of printing the raw value, after awaiting loadStaffTypeLabels()
    // once at startup.
    // ============================================================

    var staffTypeLabels = null;
    var staffTypeLabelsPromise = null;

    function loadStaffTypeLabels() {
        if (staffTypeLabelsPromise) return staffTypeLabelsPromise;
        staffTypeLabelsPromise = fetch('api/employee-types/labels')
            .then(function (response) { return response.json(); })
            .then(function (data) {
                staffTypeLabels = (data.success && data.labels) || {};
                return staffTypeLabels;
            })
            .catch(function () {
                staffTypeLabels = {};
                return staffTypeLabels;
            });
        return staffTypeLabelsPromise;
    }

    /**
     * "Generated Dec 1, 2026 2:15 PM by Payroll Master" — the date/time stamp
     * printed on reports, matching the one on PDF/Excel exports.
     */
    function generatedStamp() {
        var now = new Date();
        var date = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        var time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
        var name = '';
        try {
            name = (JSON.parse(localStorage.getItem('ppUser') || '{}').name) || '';
        } catch (e) { /* no stored user: leave the name off */ }
        return 'Generated ' + date + ' ' + time + (name ? ' by ' + name : '');
    }

    /**
     * A time in/out without its date: timeText('07:36') → "7:36 AM". Pass the
     * day's time in as `after` when formatting a time out: an out earlier than
     * the in (an overnight shift) gets " (next day)". '—' when there is no time.
     */
    function timeText(hhmm, after) {
        if (!hhmm) return '—';
        var t = String(hhmm).split(':').map(Number);
        var time = (t[0] % 12 || 12) + ':' + String(t[1] || 0).padStart(2, '0') + (t[0] < 12 ? ' AM' : ' PM');
        return after && String(hhmm).slice(0, 5) < String(after).slice(0, 5) ? time + ' (next day)' : time;
    }

    /** The current display name for a staff type code (Faculty/Admin/Faculty-Admin); any other value (Utility, a custom type, etc.) is returned as-is. */
    function staffTypeLabel(code) {
        return (staffTypeLabels && staffTypeLabels[code]) || code;
    }

    // ============================================================
    // EMPLOYEE TYPE OPTIONS — every type an "Employee Type" filter dropdown
    // should offer (the three built-ins plus every type added in Maintenance
    // → Employee Types, api/employee-types/options), so a page's dropdown
    // isn't stuck with only Faculty/Admin/Faculty-Admin once more types
    // exist. Use populateEmployeeTypeSelect() to fill a <select> with them
    // while keeping its first ("All ...") option.
    // ============================================================

    var employeeTypeOptionsPromise = null;

    function loadEmployeeTypeOptions() {
        if (employeeTypeOptionsPromise) return employeeTypeOptionsPromise;
        employeeTypeOptionsPromise = fetch('api/employee-types/options')
            .then(function (response) { return response.json(); })
            .then(function (data) { return (data.success && data.options) || []; })
            .catch(function () { return []; });
        return employeeTypeOptionsPromise;
    }

    function escapeHtmlForOptions(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /**
     * Fills a <select> with one <option value="..."> per employee type,
     * keeping whatever first option it already has (the hidden "All ..."
     * placeholder) untouched. options is the array from loadEmployeeTypeOptions().
     */
    function populateEmployeeTypeSelect(select, options) {
        if (!select) return;
        var first = select.querySelector('option');
        var firstHtml = first ? first.outerHTML : '';
        select.innerHTML = firstHtml + options.map(function (o) {
            return '<option value="' + escapeHtmlForOptions(o.value) + '">' + escapeHtmlForOptions(o.label) + '</option>';
        }).join('');
    }

    // ============================================================
    // EXPORT
    // ============================================================

    global.PayrollProLayout = {

        init: init,

        NAV_ITEMS: NAV_ITEMS,

        ADMIN_NAV_ITEMS:
            SYSTEM_ADMIN_NAV_ITEMS,

        ATTENDANCE_MONITORING_STAFF_NAV_ITEMS:
            ATTENDANCE_MONITORING_STAFF_NAV_ITEMS,

        loadStaffTypeLabels: loadStaffTypeLabels,

        staffTypeLabel: staffTypeLabel,

        generatedStamp: generatedStamp,

        timeText: timeText,

        loadEmployeeTypeOptions: loadEmployeeTypeOptions,

        populateEmployeeTypeSelect: populateEmployeeTypeSelect

    };


})(window);