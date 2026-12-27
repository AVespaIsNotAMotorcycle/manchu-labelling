# Deploying

The app runs on one server with Docker Compose: the API, MongoDB, and Caddy, which serves the client
and gets HTTPS certificates from Let's Encrypt. MongoDB is only on an internal network and needs a
password. The database and images are backed up to Cloudflare R2 every night.

Nothing here has been deployed yet. These steps were tested by running the stack locally.

## Before you start

- A server with Docker and the Compose plugin, at least 2 GB of memory (each login uses about 128 MB
  briefly), and enough disk for the images (about 6.4 GB per 100,000 crops).
- A domain name pointing at the server.
- An SMTP service for email, such as Postmark, Amazon SES, or your email provider's SMTP.
- A Cloudflare R2 bucket and an API token that can write to it.
- [`age`](https://github.com/FiloSottile/age), on the server and on your own computer, to encrypt
  backups (`apt install age`).
- **Fonts:** the images leave out `client/src/fonts/`, because those fonts are all rights reserved.
  Users get Noto Sans Mongolian, and can add font files of their own, which stay in their browser.

## First setup

1. Allow only SSH, HTTP, and HTTPS through the server's firewall, for example with
   `ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable`. Docker's published ports are
   only 80 and 443.
2. Clone the repository on the server, and copy `deploy/.env.example` to `deploy/.env`. Fill it in,
   making each secret with `openssl rand -hex 32`. Do not use base64 for `MONGO_APP_PASSWORD`: it goes
   into a URL, where a `/` stops the API from starting. Keep a copy of `.env` somewhere safe and
   private: without `SECRETS_KEY`, two-factor logins stop working. Run `chmod 600 .env`, since it holds
   every secret.

   For `BACKUP_RECIPIENT`, run `age-keygen -o manchu-backup.key` on your own computer and copy the public
   key it prints. Keep the key file somewhere safe and off the server. Nothing can restore the backups
   without it.
3. Start everything from the `deploy` folder:

   ```sh
   cd deploy
   docker compose up -d --build
   docker compose logs -f api   # "Server listening on port 3001" means it is up
   ```

4. Create the first admin. The password is asked for, so it stays out of shell history:

   ```sh
   docker compose exec api node server/src/scripts/create-user.ts you@example.com --admin
   ```

5. Log in at `https://<your domain>`, open **Account**, and turn on two-factor authentication.
   Admin and reviewer tools refuse to work until you do.
6. Invite people from the **Admin** tab. Each link works once, for 14 days.

## Images and data

Volumes, crops, known labels, and quiz images are prepared on your own machine, as in development.
`copy-data` then moves them to the server's empty database. It keeps IDs, held-back choices, and the
checks moved to the quiz. It leaves behind accounts, labels, quiz answers, disputes, reviews, and releases,
along with answers confirmed from held-back words, since those rest on the labels left behind.

1. On your own machine, with the development database running, export to a new folder. This only reads
   the database. Check the counts it prints, including what is left behind:

   ```sh
   docker compose up -d mongo
   npm run copy-data -w server -- export data/app-data
   ```

2. Copy the folder to your home folder on the server:

   ```sh
   rsync -a data/app-data server:
   ```

3. On the server, from the `deploy` folder, import it. It runs as root because it writes to the image
   volume. It refuses to run if the database already has any of this data:

   ```sh
   docker compose run --rm --user root -v ~/app-data:/app-data:ro api \
     node server/src/scripts/copy-data.ts import /app-data
   ```

4. Delete `app-data` in both places. It holds the answers to the hidden checks.

This is for the first setup only. `import-segments` and `import-training` do not work in the API
container yet: they need git or write images to the wrong folder. Adding a volume to a running server
needs that fixed first.

Images are served from the server's disk and synced to R2 each night. Serving them straight from R2
would need a storage adapter in the API, which is not built yet.

## Backups

`backup.sh` dumps the database, encrypts it, and uploads it to `backups/mongo-<time>.archive.gz.age` in
the bucket. It then syncs the images to `storage/`. The images are not encrypted by the script. The server only
has the public key, so someone who breaks into it, or into the bucket, cannot read old backups. Run it nightly from cron:

```sh
crontab -e
# 30 3 * * * /path/to/manchu-labelling/deploy/backup.sh >> /var/log/manchu-backup.log 2>&1
```

Set a lifecycle rule on the bucket to delete old dumps, such as after 90 days, and try a restore now
and then. Decrypt the file on your own computer, so that the private key never goes to the server, and
send the result over SSH:

```sh
aws s3 cp s3://<bucket>/backups/<file> - --endpoint-url https://<account>.r2.cloudflarestorage.com |
  age --decrypt --identity manchu-backup.key |
  ssh server 'cd /path/to/manchu-labelling/deploy && docker compose exec -T mongo bash -c '"'"'mongorestore --config <(printf "password: \"%s\"\n" "$MONGO_INITDB_ROOT_PASSWORD") --username root --authenticationDatabase admin --archive --gzip --drop'"'"
```

## Updating

```sh
git pull
cd deploy
docker compose up -d --build
```

The API updates its indexes when it starts. Sessions survive restarts, since they are in MongoDB.

## Security alerts

Repeated failed logins, account deletions, and changes to two-factor settings are logged as JSON lines
with `"level":"alert"`, and emailed to `ALERT_EMAIL` if it is set:

```sh
docker compose logs api | grep '"level":"alert"'
```

## Releases

Releases are made where the database is, with `ANNOTATOR_ID_SECRET` set. It must be the same for
every release, so store it with the other secrets:

```sh
docker compose exec -e ANNOTATOR_ID_SECRET=... api node server/src/scripts/export-release.ts 0.1.0 --out /tmp/release-0.1.0
docker compose cp api:/tmp/release-0.1.0 ./release-0.1.0
```

Then copy the folder off the server, upload it to Zenodo or Hugging Face, and record the DOI with
`set-release-doi`.
