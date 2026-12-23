#!/bin/bash
# Copies the database and the images to Cloudflare R2. Run it nightly from cron (see README.md).
# Database dumps are encrypted before they leave this server, and kept by date. Images are synced, since
# they never change once made.
set -euo pipefail
cd "$(dirname "$0")"
set -a
. ./.env
set +a

: "${BACKUP_RECIPIENT:?Set BACKUP_RECIPIENT in .env to the public key from age-keygen}"
command -v age >/dev/null || { echo "Install age first, for example with: apt install age" >&2; exit 1; }

stamp=$(date -u +%Y-%m-%dT%H%M%SZ)
endpoint="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

# Docker reads these from the environment. Giving their values with -e would show them to every user of
# this server in the process list.
export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto
aws() {
  docker run --rm -i -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION "$@"
}

# Processes in a container also show in this server's process list, so mongodump reads the password from
# a pipe, written by the shell itself.
docker compose exec -T mongo bash -c \
  'mongodump --config <(printf "password: \"%s\"\n" "$MONGO_INITDB_ROOT_PASSWORD") --username root --authenticationDatabase admin --db manchu-labelling --archive --gzip' |
  age --encrypt --recipient "$BACKUP_RECIPIENT" |
  aws amazon/aws-cli:2.27.0 s3 cp - "s3://${R2_BUCKET}/backups/mongo-${stamp}.archive.gz.age" --endpoint-url "$endpoint"

aws -v manchu-labelling_storage:/storage:ro amazon/aws-cli:2.27.0 \
  s3 sync /storage "s3://${R2_BUCKET}/storage" --endpoint-url "$endpoint" --only-show-errors

echo "Backed up to ${R2_BUCKET} at ${stamp}"
