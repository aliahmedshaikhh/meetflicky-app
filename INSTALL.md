# Installing Flicky on your own server

This guide puts Flicky on one **Ubuntu 24.04** server (a VPS from Hetzner, DigitalOcean, AWS Lightsail and so on).
Flicky, its database (PostgreSQL), HTTPS (Caddy) and voice (LiveKit) all run on that one machine.

**Time:** about an hour.

**You need:**
- **A server** with 4 GB of memory and 2 CPUs or more. Choose a region close to your families. For the UAE, check where
  children's data may be stored under the Child Digital Safety Law.
- **Two domain names** pointing at the server's IP address (DNS "A" records):
  - `app.yourdomain.com` for Flicky
  - `live.yourdomain.com` for voice
- **An email sending service** that gives you SMTP settings (Postmark, Amazon SES, Mailgun, Brevo and similar).
- **Stripe and Anthropic accounts.** They are optional at first; Flicky runs without them.

In this guide, the domains are written as `app.example.com` and `live.example.com`. Use yours instead.

---

## 1. Prepare the server

Sign in to the server as root or as a user with `sudo`.

```bash
sudo apt update && sudo apt upgrade -y
```

```bash
sudo apt install -y postgresql rsync ufw unattended-upgrades
```

```bash
sudo dpkg-reconfigure -plow unattended-upgrades
```

The firewall lets in SSH, the web, and LiveKit's voice ports, and nothing else:

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw allow 7881/tcp && sudo ufw allow 50000:60000/udp && sudo ufw enable
```

Install **Node.js 22** from NodeSource (https://github.com/nodesource/distributions), then check the version:

```bash
node --version
```

It must print `v22.` followed by more numbers.

## 2. Make users and folders

Flicky and LiveKit each run as their own user without a login. Only the `flicky` user can read Flicky's data folder.

```bash
sudo useradd --system --home /opt/flicky --shell /usr/sbin/nologin flicky
```

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin livekit
```

```bash
sudo mkdir -p /opt/flicky /var/lib/flicky/backups && sudo chown -R flicky:flicky /opt/flicky /var/lib/flicky && sudo chmod 700 /var/lib/flicky
```

## 3. Database

Make a database user with a long random password. Write the password down; it goes into `.env` in step 4.

```bash
openssl rand -hex 24
```

```bash
sudo -u postgres psql -c "create user flicky with password 'PASTE-THE-PASSWORD';" -c "create database flicky owner flicky;"
```

PostgreSQL on Ubuntu listens only on the server itself, which is what Flicky needs.

## 4. Copy Flicky to the server

On **your Mac**, in the Flicky folder, copy the code across. This leaves out tests, local data and your Mac's `.env`.

```bash
rsync -av --delete --exclude node_modules --exclude .env --exclude 'server/.data' --exclude tools --exclude tests --exclude test-results --exclude playwright-report --exclude .git ./ YOUR-USER@app.example.com:/tmp/flicky/
```

On **the server**, move the code into place and install what it needs. `--omit=dev` leaves out the test tools.

```bash
sudo rsync -a --delete --exclude .env /tmp/flicky/ /opt/flicky/ && sudo chown -R flicky:flicky /opt/flicky
```

```bash
cd /opt/flicky && sudo -u flicky npm ci --omit=dev
```

Create the settings file from the example, then open it to fill it in:

```bash
sudo cp /opt/flicky/deploy/env.example /opt/flicky/.env && sudo chown flicky:flicky /opt/flicky/.env && sudo chmod 600 /opt/flicky/.env
```

```bash
sudo nano /opt/flicky/.env
```

Fill in:
- `APP_URL`: your app domain, starting with `https://`.
- `FLICKY_SECRET`: make one with `openssl rand -hex 32`. **Also save it in your password manager.** A backup can only be
  restored with the same secret, because it unlocks family codes and the private files.
- `DATABASE_URL`: the password from step 3.
- `SMTP_URL` and `MAIL_FROM`: from your email service. The `MAIL_FROM` domain must be verified there, or emails land in spam.
- The LiveKit lines come in step 5. Stripe and Anthropic can wait.

Never add `DEV_TOOLS` or `SEED_DEMO`. The server refuses to start with them: they show sign-in links and the made-up
families.

## 5. Voice (LiveKit)

1. Download the LiveKit server for Linux (amd64), version 1.14.0, from https://github.com/livekit/livekit/releases. Check
   it against the release's checksums file.
2. Put the `livekit-server` program in `/usr/local/bin/`.
3. Make an API key and secret:

   ```bash
   echo "API$(openssl rand -hex 6)  $(openssl rand -hex 32)"
   ```

   The first word is the key and the second is the secret.

4. Set up the config, the key file and the service:

   ```bash
   sudo mkdir -p /etc/livekit && sudo cp /opt/flicky/deploy/livekit.yaml /etc/livekit/ && sudo cp /opt/flicky/deploy/livekit.service /etc/systemd/system/
   ```

5. Put the key and secret into `/etc/livekit/livekit.env`, written as `LIVEKIT_KEYS="THE-KEY: THE-SECRET"`, then lock the file:

   ```bash
   sudo nano /etc/livekit/livekit.env
   ```

   ```bash
   sudo chown root:livekit /etc/livekit/livekit.env && sudo chmod 640 /etc/livekit/livekit.env
   ```

6. Put the same key and secret into Flicky's `.env` as `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`, with
   `LIVEKIT_URL=wss://live.example.com`.
7. Start LiveKit:

   ```bash
   sudo systemctl daemon-reload && sudo systemctl enable --now livekit
   ```

## 6. HTTPS (Caddy)

1. Install Caddy from its Ubuntu package (https://caddyserver.com/docs/install#debian-ubuntu-raspbian).
2. Copy Flicky's config into place:

   ```bash
   sudo cp /opt/flicky/deploy/Caddyfile /etc/caddy/Caddyfile
   ```

3. Replace `app.example.com` and `live.example.com` with your two domains:

   ```bash
   sudo nano /etc/caddy/Caddyfile
   ```

4. Reload Caddy:

   ```bash
   sudo systemctl reload caddy
   ```

Caddy gets the certificates and renews them automatically. Its logs drop the keys in sign-in and download links.

## 7. Start Flicky

```bash
sudo cp /opt/flicky/deploy/flicky.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now flicky
```

```bash
sudo journalctl -u flicky -n 30 --no-pager
```

If a setting is missing or unsafe, the log says which one and Flicky stays stopped. Fix `.env`, then restart:

```bash
sudo systemctl restart flicky
```

Check that it answers:

```bash
curl -s https://app.example.com/healthz
```

It should print `{"ok":true}`.

## 8. Your owner account

A new install has no people in it: no families, no staff and no squads. Create your own owner account. Stop Flicky
first, because the script writes to the database directly.

```bash
sudo systemctl stop flicky
```

```bash
cd /opt/flicky && sudo -u flicky node scripts/create-owner.mjs --email you@yourdomain.com --first Hassan
```

```bash
sudo systemctl start flicky
```

The script prints a setup key. Add it to an authenticator app (Google Authenticator, 1Password, Authy). Then open
`https://app.example.com/portal/`. You sign in with the email link, then the app's 6-digit code. From the portal:
- invite staff
- create squads and add facilitators
- check the settings (prices, questions, Flick)

Running the script again for the same email gives you a new setup key, for example if you lose your phone.

## 9. Backups

Every night at 02:30 the server writes one backup file to `/var/lib/flicky/backups`. It holds the whole database and the
private files, and the newest 14 are kept. Turn it on:

```bash
sudo cp /opt/flicky/deploy/flicky-backup.service /opt/flicky/deploy/flicky-backup.timer /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now flicky-backup.timer
```

Run one now to check it works:

```bash
sudo systemctl start flicky-backup && ls -lh /var/lib/flicky/backups
```

**Copy backups off the server too.** A backup on the same disk doesn't survive losing the server. Use your provider's
backup or storage-box service, or `rsync` to another machine every night.

The files hold children's data. Keep the copies private and encrypted, and delete them at the same pace as the
originals.

**To restore** (stop Flicky first; this replaces all data):

```bash
sudo systemctl stop flicky
```

```bash
cd /opt/flicky && sudo -u flicky node scripts/restore.mjs --from /var/lib/flicky/backups/FILE.jsonl.gz --yes
```

```bash
sudo systemctl start flicky
```

Practise a restore once on a spare server, so you know it works before you need it.

## 10. Payments and Flick (when you're ready)

**Stripe:**
1. In the Stripe dashboard, go to Developers > API keys and copy the secret key into `STRIPE_SECRET_KEY`.
2. Under Developers > Webhooks, add `https://app.example.com/payments/webhook` with the event
   `checkout.session.completed`.
3. Copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
4. Start with test keys (`sk_test_…`). The log warns that no real money moves.

**Claude:** put your key from console.anthropic.com in `ANTHROPIC_API_KEY`. Then open the portal at Flick quality and run
the check before you rely on it.

After changing `.env`, restart Flicky:

```bash
sudo systemctl restart flicky
```

## 11. Updating Flicky

Copy the new version across as in step 4, then:

```bash
cd /opt/flicky && sudo -u flicky npm ci --omit=dev && sudo systemctl restart flicky
```

Flicky updates its database tables by itself when it starts. Take a backup first:

```bash
sudo systemctl start flicky-backup
```

## What to watch

| What | How |
| --- | --- |
| Is it up? | Point an uptime monitor (UptimeRobot, Better Stack…) at `https://app.example.com/healthz`. |
| Errors | `sudo journalctl -u flicky -p err --since today` |
| Daily summary | `sudo journalctl -u flicky --since yesterday \| grep "daily summary"`: emails sent, and how often Flick's AI answered or fell back to its rules. |
| Voice | `sudo journalctl -u livekit -n 50` |
| Disk | `df -h /var/lib`. Backups and consent forms live there. |
| Safety | Urgent safety flags are emailed to safeguarding staff. Check that those emails arrive. |

## Limits to know

- **One process.** Flicky's rules keep the live data in memory and save it to PostgreSQL after every change. That is
  fine for one server with a few thousand families, but you can't run two copies side by side. Growing past that means
  moving each area into its own tables, which is a later project.
- **Rate limits** count per visitor address and are set in config (`rateLimits`). If a school's whole network shares one
  address and hits a limit, that rule can be raised in the database config (`rateLimits`), without a code change.
- **Voice on strict networks.** Some school networks block UDP. LiveKit then falls back to TCP port 7881. If calls still
  fail there, LiveKit's built-in TURN over port 443 is the next step (LiveKit's docs: "TURN").
