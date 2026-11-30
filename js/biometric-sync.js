/**
 * Biometric Device Sync (Utility module) and the scanner's live status
 * ---------------------------------------------------------------
 * The "Sync Device" button on biometric-devices.html pulls attendance logs from the
 * ZKTeco K40 into daily_time_record (POST api/biometric/sync).
 * Available to the System Administrator — the server refuses
 * any other role. The live badge (dtr.html and biometric-devices.html)
 * shows whether the scanner is connected.
 * ---------------------------------------------------------------
 */
(function () {

    'use strict';

    var syncButton = document.getElementById('syncDeviceBtn');

    if (!syncButton && !document.getElementById('liveSyncBadge')) return;

    // Live sync: the server records scans from the K40 within seconds
    // (BiometricLiveSync). Check api/biometric/status every few seconds and
    // reload the table when its "changes" count goes up. Skipped while the
    // tab is hidden or a dialog is open, so nothing changes under the user.
    var liveBadge = document.getElementById('liveSyncBadge');
    var lastChanges = null;
    var pendingReload = false;

    function showLive(status) {
        if (!liveBadge) return;
        liveBadge.hidden = !status || !status.live;
        if (liveBadge.hidden) return;
        liveBadge.classList.toggle('offline', !status.connected);
        liveBadge.title = status.connected
            ? 'Connected to the scanner. New scans appear here within seconds.'
            : 'Cannot reach the scanner right now. Retrying automatically.';
        liveBadge.lastElementChild.textContent = status.connected ? 'Live' : 'Scanner offline';
    }

    function checkStatus() {
        if (document.hidden) return;
        fetch('api/biometric/status')
            .then(function (response) { return response.ok ? response.json() : null; })
            .then(function (status) {
                showLive(status);
                if (!status) return;
                if (lastChanges !== null && status.changes !== lastChanges) pendingReload = true;
                lastChanges = status.changes;
                if (pendingReload && !document.querySelector('.modal.show')) {
                    pendingReload = false;
                    document.dispatchEvent(new CustomEvent('pp:dtr-synced'));
                }
            })
            .catch(function () { showLive(null); });
    }

    checkStatus();
    setInterval(checkStatus, 3000);

    if (syncButton) syncButton.addEventListener('click', function () {

        var originalText = syncButton.innerHTML;

        function restoreLater() {
            setTimeout(function () {
                syncButton.innerHTML = originalText;
            }, 2500);
        }

        function showFailed(message) {
            syncButton.disabled = false;
            syncButton.innerHTML = '<i class="bi bi-exclamation-triangle me-1"></i>Sync Failed';
            if (window.PPToast) PPToast.error(message);
            restoreLater();
        }

        syncButton.disabled = true;
        syncButton.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Syncing...';

        fetch('api/biometric/sync', { method: 'POST' })
            .then(function (response) {
                return response.json().then(function (data) {
                    return { ok: response.ok, data: data };
                });
            })
            .then(function (result) {
                if (!result.ok || !result.data.success) {
                    showFailed(result.data.message || 'Device sync failed.');
                    return;
                }

                syncButton.disabled = false;
                syncButton.innerHTML = '<i class="bi bi-check-circle me-1"></i>Sync Complete';

                // Let the DTR table reload with the new punches.
                document.dispatchEvent(new CustomEvent('pp:dtr-synced'));

                if (window.PPToast) {
                    var invalid = result.data.skipped_invalid || 0;
                    var message = 'Synced ' + result.data.total_logs_from_device + ' log(s) from the device — ' +
                        result.data.inserted + ' new, ' +
                        result.data.skipped_no_matching_employee + ' unmatched' +
                        (invalid > 0 ? ', ' + invalid + ' dropped (unreadable timestamp).' : '.');
                    // A dropped punch can no longer be re-read once the device's log is
                    // cleared, so make sure this is seen rather than just a quiet toast.
                    if (invalid > 0) { PPToast.error(message); } else { PPToast.success(message); }
                }

                restoreLater();
            })
            .catch(function (error) {
                console.error('[Biometric Sync]', error);
                showFailed('Could not reach the sync endpoint. Is the Spring Boot backend running?');
            });
    });

})();
