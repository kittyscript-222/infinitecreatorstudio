# Private staging on your own server

Use one Linux x86-64 host with Docker Engine, the Docker Compose plugin 2.40 or newer, OpenSSL and curl. Reserve port 3180 on loopback. Docker must be able to pull the pinned PostgreSQL 16 image on first use. The staging stack runs independently of the development database. Use synthetic data only.

## First installation

Place the image archive, Source.zip and SHA256SUMS in a private directory on the server. Keep the extracted directory for subsequent upgrades. Run these commands as the deployment user.

```sh
sha256sum -c SHA256SUMS
docker load -i studio-linux-amd64.tar.gz
unzip -q Source.zip -d studio
cd studio
sh scripts/stage.sh init
sh scripts/stage.sh up
sh scripts/stage.sh status
sh scripts/stage.sh smoke
```

The image tag is ics:stage-e66224e. The tested runtime is unchanged from ccbdca3. Later changes add tests and host deployment files. To build locally instead of loading the archive, run the following inside the extracted repository before initialization.

```sh
docker build -t ics:stage-e66224e .
```

The init command runs once and refuses to overwrite existing keys. Keep .local/staging private and backed up alongside the Docker volume ics-stage_stage-data. Never upload that directory to source control or attach it to a support ticket. The migration job alone receives schema owner credentials. The application uses a restricted database login.

## Access and maintenance

The gateway listens on 127.0.0.1 port 3180 on the server. With your server account and hostname, forward it over SSH from your computer.

```sh
ssh -N -L 3180:127.0.0.1:3180 user@your-server
```

Open http://localhost:3180 and http://admin.localhost:3180/login on that computer. The private stack serves the site and login pages. It has no user credentials, email delivery, active owner or live provider access. Sign-in and file scanning require further configuration. The web, database and worker use an internal network. Only the fixed gateway joins the edge network. Do not expose this HTTP gateway to the internet.

Run `sh scripts/stage.sh check` to see outstanding controls. Expect a nonzero exit and HTTP 503 on readiness until dependencies are configured. Container health measures service availability. It does not authorize launch.

Run `sh scripts/stage.sh stop` to stop services while retaining data. Run `sh scripts/stage.sh up` to start again. Back up the database and stop the stack before applying a new release. Supply STAGE_IMAGE with the new image tag on all subsequent commands. Use the same directory and keys. Never reinitialize keys against an existing volume.

## Integration staging

Use docs/production.md and docs/release.md to provision a separate HTTPS integration environment with approved network access, separate studio and admin origins, real scanning with current signatures, a verified login provider, a verified owner, provider sandboxes and separate signing keys. Verify backups, sign-in, tenant isolation, publishing approval and webhook delivery before sending any real user traffic. Do not reuse local development secrets or customer records.
