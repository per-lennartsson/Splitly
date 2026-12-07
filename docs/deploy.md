# Deploying Splitly

The image is built in a terminal on the Docker host; the Portainer stack
(`docker-compose.yml`) only runs the `splitly-app:latest` tag. Migrations run
automatically when the container starts.

## Environment variables (set on the stack)

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (the database is on the external `postgres` network) |
| `BETTER_AUTH_URL` | `https://splitly.per-lennartsson.se` |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `AUTHENTIK_ISSUER` | `https://auth.per-lennartsson.se/application/o/splitly/` |
| `AUTHENTIK_CLIENT_ID` | from the Authentik provider `splitly` |
| `AUTHENTIK_CLIENT_SECRET` | from the Authentik provider `splitly` |
| `APP_PORT` | host port, default `3000` |

`NEXTAUTH_URL` and `NEXTAUTH_SECRET` are no longer used.

## Build

```bash
git pull
docker compose -f docker-compose.build.yml build
```

Then redeploy the stack in Portainer, with "re-pull image" off (the image only
exists locally).

## Switching from password login to Authentik (one time)

Do these in order.

1. **Keep the old image** so you can go back, before building the new one:
   `docker tag splitly-app:latest splitly-app:pre-authentik`
2. **Back up the database:**
   `docker exec <postgres-container> pg_dump -U <db-user> -Fc <db-name> > splitly-before-authentik.dump`
3. **Check for emails that differ only by case** (should return no rows; the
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
5. **In Authentik, keep "Allow users to change email" off** (System > Settings).
   Splitly matches accounts by email and the provider reports every email as
   verified, so a user who could change theirs could take over another account.
6. Set the environment variables above, build, and redeploy.

**Everyone has to log in again.** Users keep their groups and history: the first
Authentik login with the same email is linked to the existing account.

### Rolling back

The migration only adds columns and tables and makes `password_hash` optional,
so the old image still works with the database. Accounts and guests created
after the switch have no password hash, which the old code cannot read; give
them an unusable one first:

```sql
UPDATE users SET password_hash = '!' WHERE password_hash IS NULL;
```

Then run `splitly-app:pre-authentik` with the old `NEXTAUTH_*` variables.

## Signing in locally

The production provider only allows the production redirect URI. For local
development, add `http://localhost:3000/api/auth/callback/authentik` to a
separate (development) Authentik provider and put its issuer, client id and
secret in `.env`. After pulling this change, regenerate the Prisma client once:
`docker compose -f docker-compose.dev.yml run --rm app npx prisma generate`.
