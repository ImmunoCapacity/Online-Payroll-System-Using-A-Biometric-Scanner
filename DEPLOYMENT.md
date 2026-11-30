# Deployment

How to run PayrollPro beyond `mvn spring-boot:run` in an IDE: starting it with
one double-click, having it start on its own after a reboot, and reaching it
from outside this network. See `backend/README.md` first for the one-time
setup (database, JACOB, the K40, application.properties).

The K40 only exists on this computer's local network — a shared/cloud web
host can't reach it. So instead of hosting the app somewhere else, this
project runs the whole system on one Windows PC (the "server laptop") and,
if remote access is needed, tunnels into that same local server rather than
moving the app anywhere.

## Part A — Running it on this computer

Double-click **`start-payroll.bat`** in the project root. It:

1. Starts MySQL (via XAMPP) if it isn't already running.
2. Stops an old PayrollPro instance still holding port 8080, if one is running.
3. Builds the system (`mvn package`) the first time, or whenever the Java
   source is newer than the last build.
4. Starts the Cloudflare Tunnel too, if Part C below has been set up.
5. Starts the server at `http://localhost:8080`.

Keep the window open while using the system; closing it (or Ctrl+C) stops
the server. Editing `application.properties` (email, device IP, etc.) takes
effect on the next start — no rebuild needed for that file specifically.

## Part B — Starting automatically after a reboot

For a laptop that should come back up on its own after a power cut or
restart, without anyone double-clicking anything:

1. Build the jar once: `mvn package -DskipTests` from `backend/`.
2. Set MySQL and (if used) the Cloudflare Tunnel to run as Windows services,
   so they're up before anything tries to use them.
3. Open **Task Scheduler** → Create Task:
   - Trigger: **At startup** (add a short delay, e.g. 1 minute, so MySQL has
     time to come up first).
   - Action: run `deploy\run-payroll-server.bat`.
   - "Run whether user is logged on or not", so it works after an unattended
     reboot.
4. Output goes to `logs\payroll.log` in the project folder — check there
   first if the service doesn't seem to have started.

Unlike `start-payroll.bat`, this script does **not** build the jar for you —
build it yourself first (step 1) and rebuild after any code change.

## Part C — Reaching it from outside this network (Cloudflare Tunnel)

This exposes `http://localhost:8080` at a domain you choose, without opening
any port on your router, by having this computer make an outbound connection
to Cloudflare instead of accepting inbound ones.

1. Install `cloudflared` (Cloudflare's tunnel client) and sign in:
   ```
   cloudflared tunnel login
   ```
2. Create a tunnel and route a hostname to it (replace with your own domain,
   already added to Cloudflare DNS):
   ```
   cloudflared tunnel create payroll
   cloudflared tunnel route dns payroll payroll.example.com
   ```
3. Copy `deploy/cloudflared-config.example.yml` to
   `C:\Users\<you>\.cloudflared\config.yml` and fill in the tunnel ID,
   your Windows user name, and the hostname you routed in step 2.
4. Either:
   - run `cloudflared tunnel run` manually (or let `start-payroll.bat` start
     it, per Part A), or
   - install it as a Windows service so it survives a reboot on its own:
     ```
     cloudflared service install
     ```

Once routed, the session cookie should also be marked `Secure` — see the
comment on `server.servlet.session.cookie.secure` in
`backend/src/main/resources/application.properties`.

## Checklist before leaving a deployment unattended

- [ ] MySQL set to start automatically (service, or confirmed to survive a reboot).
- [ ] The jar is built and up to date (`mvn package -DskipTests`).
- [ ] `bootstrap.admin.email` / `password` cleared in `application.properties`
  after the first System Administrator account was created.
- [ ] `spring.mail.password` and any other secret moved out of a file tracked
  by git, if this hasn't been done already.
- [ ] The K40's IP matches both the Connection Settings **and** a Registered
  Devices row on the Biometric Device page (see `backend/README.md`, step 6)
  — if they don't match, syncing silently stops saving anything.
- [ ] `logs\payroll.log` (or the Task Scheduler task's history) checked after
  the first unattended start.
