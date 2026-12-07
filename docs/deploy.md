# Deploying Splitly

The image is built in a terminal on the Docker host; the Portainer stack
(`docker-compose.yml`) only runs the `splitly-app:latest` tag. Migrations run
automatically when the container starts.

**Upgrading from the password-login version?** Do
[the one-time switch](#switching-from-password-login-to-authentik-one-time)
instead of the steps under Build. It starts with things that must happen before
anything is built.

## Environment variables (set on the stack)

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (the database is on the external `postgres` network) |
| `BETTER_AUTH_URL` | `https://splitly.per-lennartsson.se`, exactly the address in the browser |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `AUTHENTIK_ISSUER` | `https://auth.per-lennartsson.se/application/o/splitly/` |
| `AUTHENTIK_CLIENT_ID` | from the Authentik provider `splitly` |
| `AUTHENTIK_CLIENT_SECRET` | from the Authentik provider `splitly` |
| `APP_BIND` | **the Docker host's LAN IP** (see below) |
| `APP_PORT` | host port, default `3000` |

`NEXTAUTH_URL` and `NEXTAUTH_SECRET` are no longer used.

The container refuses to start (and does not migrate) if one of the
`BETTER_AUTH_*` or `AUTHENTIK_*` variables is missing or empty, or the secret is
the example value; the log names the variable.

The redirect URI to register on the Authentik provider is
`https://splitly.per-lennartsson.se/api/auth/callback/authentik`.

### `APP_BIND`: set it, or the site is unreachable

The app port is published on `127.0.0.1` unless `APP_BIND` says otherwise. The
Cloudflare tunnel runs in a Home Assistant add-on, on another host/container, so
it cannot reach the Docker host's loopback. Set `APP_BIND` to the Docker host's
LAN IP (e.g. `192.168.1.10`) and point the tunnel at
`http://<that-ip>:<APP_PORT>`.

Use the app through `BETTER_AUTH_URL` only. Opening it by IP over http cannot log
in, and changes sent from any other origin are refused with 403.

## Build

```bash
git pull
docker compose -f docker-compose.build.yml build
```

Then redeploy the stack in Portainer, with "re-pull image" off (the image only
exists locally).

## Switching from password login to Authentik (one time)

Do these in order. Nothing is built until step 6.

1. **Note the current stack** before editing it: copy its compose content and all
   its variables, including the values of `NEXTAUTH_SECRET` and `NEXTAUTH_URL`,
   somewhere safe. A rollback needs them.
2. **Keep the old image.** Find what the running container really uses (the name
   depends on how the stack was created) and tag exactly that:

   ```bash
   docker ps --format '{{.Names}}\t{{.Image}}'          # find the Splitly app container
   docker images                                        # the image names on this host
   docker tag "$(docker inspect --format '{{.Image}}' <app-container>)" splitly-app:pre-authentik
   docker images splitly-app                            # pre-authentik must be listed
   ```

   Do this only while the old version is running; repeating it later would
   overwrite the tag with the new image.
3. **Back up the database:**
   `docker exec <postgres-container> pg_dump -U <db-user> -Fc <db-name> > splitly-before-authentik.dump`

   Then **check for emails that differ only by case** (should return no rows; the
   migration leaves such rows untouched, and only the lowercase one can log in):

   ```sql
   SELECT lower(email), count(*) FROM users GROUP BY 1 HAVING count(*) > 1;
   ```

4. **Import existing users into Authentik** with `scripts/import_users.py` from
   the authentik repo. It takes a CSV with a header row: `email` (required),
   `name` and `isPlaceholder` (optional; rows where it is true are skipped).
   Export it:

   ```bash
   docker exec <postgres-container> psql -U <db-user> -d <db-name> -c \
     'COPY (SELECT email, name, is_placeholder AS "isPlaceholder" FROM users WHERE is_placeholder = false ORDER BY email) TO STDOUT WITH CSV HEADER' \
     > splitly-users.csv
   ```

   Then, from the authentik repo, with `AUTHENTIK_TOKEN` set:

   ```bash
   python3 scripts/import_users.py splitly-users.csv           # dry run
   python3 scripts/import_users.py splitly-users.csv --apply
   ```

   Delete the CSV afterwards.
5. **In Authentik:** check that the provider allows the redirect URI
   `https://splitly.per-lennartsson.se/api/auth/callback/authentik`, and **keep
   "Allow users to change email" off** (System > Settings). Splitly matches
   accounts by email and the provider reports every email as verified, so a user
   who could change theirs could take over another account.
6. **Build** the new image: `git pull`, then
   `docker compose -f docker-compose.build.yml build`.
7. **Update the Portainer stack:** replace its whole compose content with the new
   `docker-compose.yml`, set the variables listed above (including `APP_BIND`),
   remove `NEXTAUTH_*`, and redeploy with "re-pull image" off.
8. Check the container log, then log in at `https://splitly.per-lennartsson.se`.

**Everyone has to log in again.** Users keep their groups and history: the first
Authentik login with the same email is linked to the existing account.

## Rolling back to password login

The migration only adds columns and tables and makes `password_hash` optional,
so the old image still works with the migrated database. Do not restore the
backup unless the data itself is damaged: that loses everything entered since.

1. Stop the stack in Portainer.
2. Accounts and guests created after the switch have no password hash, which the
   old code cannot read. Give them an unusable one:

   ```sql
   UPDATE users SET password_hash = '!' WHERE password_hash IS NULL;
   ```

   People who first appeared after the switch cannot log in to the old version.
3. In the stack, put back the **old** compose content you noted, but replace its
   `build:` block with the kept image:

   ```yaml
   name: splitly

   services:
     app:
       image: splitly-app:pre-authentik
       restart: unless-stopped
       environment:
         DATABASE_URL: ${DATABASE_URL}
         NEXTAUTH_URL: ${NEXTAUTH_URL}
         NEXTAUTH_SECRET: ${NEXTAUTH_SECRET}
         NODE_ENV: production
       ports:
         - "${APP_PORT:-3000}:3000"
       networks:
         - postgres

   networks:
     postgres:
       external: true
   ```

4. Set `NEXTAUTH_URL` and `NEXTAUTH_SECRET` to the noted values and redeploy,
   with "re-pull image" off.

### Upgrading again after a rollback

The migration is already recorded and does not run a second time, so users who
signed up on the old version would be refused (`account_not_linked`). Redo the
switch from step 3 (never repeat step 2: keep the existing `pre-authentik`
image), and after step 7 run:

```sql
UPDATE users SET email_verified = true WHERE is_placeholder = false;
```

## Sessions

A login is a row in `sessions`, valid for 30 days and renewed while the app is
being used, so an active user is never asked to log in again. "Log out" ends the
Splitly session only; the Authentik session stays, so the next "Log in" may go
straight through without a password.

Disabling or deleting someone in Authentik therefore does **not** end their
Splitly sessions. Disable them in Authentik first, then delete the sessions:

```sql
-- one user
DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = lower('person@example.com'));
-- everyone
DELETE FROM sessions;
```

## Signing in locally

The production provider only allows the production redirect URI. For local
development, add `http://localhost:3000/api/auth/callback/authentik` to a
separate (development) Authentik provider and put its issuer, client id and
secret in `.env`. Open the app at exactly `BETTER_AUTH_URL`
(`http://localhost:3000`), or saving anything fails with 403. After pulling this
change, regenerate the Prisma client once:
`docker compose -f docker-compose.dev.yml run --rm app npx prisma generate`.
