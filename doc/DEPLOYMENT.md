# Deployment

The whole project runs on one Linux server with Docker Compose.

| Address | Container | Source |
| --- | --- | --- |
| https://nexuno.io (`www` redirects here) | `website` | `website/` |
| https://admin.nexuno.io | `admin` | `frontend/` |
| https://api.nexuno.io/api | `backend` | `backend/` |

```text
internet ─ 80/443 ─► proxy (nginx, HTTPS) ─┬─► website
                      ▲                    ├─► admin
                 certbot (certificate)     └─► backend ─► MongoDB Atlas
                                                  └─ uploads volume
```

Only `proxy` is reachable from outside. The certificate is requested on the first start and renewed automatically.

| File | What it sets |
| --- | --- |
| `compose.yaml` | Containers, domains, volumes |
| `deploy/nginx/sites.conf` | What each domain does: redirects, upload size, rate limits, headers |
| `deploy/certbot.sh`, `deploy/nginx/certificate.sh` | Getting, renewing and loading the certificate |
| `*/Dockerfile` | How each part is built |
| `backend/.env.production` | Secrets. Exists only on the server; git ignores it |

## Before the first deployment

- **Server:** Ubuntu 22.04 or 24.04, at least 2 GB RAM (4 GB is better: the admin build needs about 2 GB), 20 GB disk plus room for uploaded videos. Ports 80 and 443 must be free.
- **DNS:** four `A` records to the server's IPv4 address: `@`, `www`, `admin`, `api`. Remove old `A` and `AAAA` records for these names; a wrong `AAAA` record stops the certificate.
- **MongoDB Atlas:** in Network Access, add the server's IP address. Use a database name of its own for production.

## First deployment

```bash
# Docker (skip if installed)
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER      # then sign out and in again

# Firewall
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw enable

# 2 GB of swap, for servers with less than 4 GB RAM
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Read-only access to the GitHub repository: add the printed key under
# GitHub repository > Settings > Deploy keys (leave "Allow write access" off)
ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519 -C nexuno-server
cat ~/.ssh/id_ed25519.pub
git clone git@github.com:kritidigitalsolutions/Bhiyu-Universum-OTT.git ~/nexuno
cd ~/nexuno

# Secrets
cp backend/.env.production.example backend/.env.production
chmod 600 backend/.env.production
nano backend/.env.production

docker compose up -d --build
```

Until the certificate arrives (usually within a minute) browsers show a warning. Then check:

```bash
docker compose ps                              # all running, "healthy" where shown
docker compose logs certbot                    # "Successfully received certificate"
curl https://api.nexuno.io/api/health          # "database":"connected"
```

## Every update

```bash
cd ~/nexuno
git pull && docker compose up -d --build
```

Images are built first while the old containers keep running, and only containers whose image changed are replaced. Their domain is unavailable for one to three seconds. If a build fails, nothing is replaced.

After changing only `backend/.env.production`, run `docker compose up -d`.

## Going back to an earlier version

```bash
git log --oneline -5
git checkout <commit> && docker compose up -d --build
git checkout main                              # before the next git pull
```

## Everyday commands

```bash
docker compose logs -f backend                 # or proxy, certbot
docker compose restart backend
docker image prune -f && docker builder prune -f --filter until=168h   # free disk space
```

Do not run `docker compose down -v`: `-v` deletes the uploaded files and the certificate.

## Backups

Uploaded files are in the `nexuno_uploads` volume, and the server is their only copy:

```bash
mkdir -p ~/backups
docker run --rm -v nexuno_uploads:/data:ro -v ~/backups:/backup alpine \
  tar czf /backup/uploads-$(date +%F).tar.gz -C /data .
```

Copy the archive to another machine. For the database, turn on Atlas backups (the free tier has none) or run `mongodump`.

## Problems

| What you see | Cause |
| --- | --- |
| Certificate warning stays | `docker compose logs certbot`. Usually DNS does not point here yet, or port 80 is closed. It tries again every 15 minutes; `docker compose restart certbot` tries now |
| `address already in use` on start | Another web server holds port 80 or 443: `sudo ss -ltnp \| grep -E ':80 \|:443 '` |
| 502 on `api.nexuno.io` | `docker compose logs backend`. Usually Atlas does not allow the server's IP, or a required value is missing |
| `env file … not found` | `backend/.env.production` does not exist yet |
| Admin sign-in is refused | `ADMIN_EMAIL` and `ADMIN_PASSWORD` create the first admin only in a database without one. Later, change it under Profile |
| Mobile codes do not arrive | `docker compose logs backend \| grep "Mobile OTP"`. `11`: allow the server's IP in the SMSGatewayHub panel. `21`: no credits. Accepted with a JobId but no SMS: look up the JobId in the panel; usually the text differs from the DLT template |
| Build ends with `Killed` or code 137 | Too little memory: add swap |

## Testing without the server

`docker compose config -q` checks the Compose file. The admin panel and the website are built for the production domains, so use `npm run dev` for development.
