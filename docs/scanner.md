# Stored uploads from Vercel

Vercel cannot mount a Unix socket. With `STORED_UPLOADS=remote`, the web server sends only file bytes and authentication headers to a dedicated HTTPS scanner. The scanner streams those bytes to ClamAV over a local socket. A clean result is valid only for that request and file digest. A failed request, timeout, invalid response or detection blocks storage. The existing [single-host deployment](production.md) can continue using its local socket directly.

## Prepare a scanner host

1. Use a dedicated host with synchronized time, a maintained ClamAV daemon and automatic signature updates. Bind ClamAV only to a Unix socket named `clamd.sock` in a dedicated directory. Allow UID 1000 to traverse the directory and connect to the socket. Keep daemon data and configuration outside that directory. Set `StreamMaxLength` and `MaxFileSize` above 4 MB, enable `AlertExceedsMax`, and monitor signature freshness, disk, memory and scan failures. Restrict access to daemon temporary files. Do not publish a ClamAV port.
2. Create a fresh random 32-byte signing key in your secret manager, encoded as 64 lowercase hex characters. Store it in a private file outside the checkout as a single line of the form `SCANNER_SECRET=<key>`. Use separate keys and instances for staging and production. The scanner needs no studio credentials, user identifiers, storage tokens or database access.
3. Use the same tested release image as the studio. Set `STUDIO_IMAGE` to its immutable digest, `SCANNER_ENV_FILE` to the absolute path of that private file and `CLAMD_DIR` to the socket directory. Run from the checkout with no studio environment file in scope.

```sh
docker compose --env-file /dev/null -p studio-scan -f compose.scanner.yaml config --quiet
docker compose --env-file /dev/null -p studio-scan -f compose.scanner.yaml up -d --wait
```

4. Terminate HTTPS on the host at a dedicated origin such as `https://scan.example.com`. Proxy only POST requests to `http://127.0.0.1:8787/v1/scan`. Preserve the path, content length, content type, request signature and ticket headers, and the response proof. Disable request buffering to disk, header and body logging, caching, compression, redirects and upstream retries. Apply edge rate limits, a 4,000,000-byte body limit and a 10-second request body timeout. Restrict ingress to trusted egress addresses where available. Keep the container port loopback-only.
5. Run one bridge per origin. Replays are rejected in memory within the 30-second timestamp tolerance while that process is running. A restart loses its recent ticket history. The bridge admits four concurrent inspections and limits its recent ticket cache to 4096 entries. Use an upstream rate limit appropriate to your traffic and alert on 503s.

## Verify before enabling

Run `npm run scanner:rehearse` locally with `clamd` on PATH or set `CLAMD_BIN` to its executable. This starts a disposable daemon and loopback bridge, checks a full-size clean file and a harmless custom rejection signature, stops the daemon and checks outage handling. This only tests the protocol and engine. Check production signatures and TLS separately.

In the staging Vercel project, set `SCANNER_ORIGIN` to the exact HTTPS origin without a trailing slash, set the matching secret as `SCANNER_SECRET`, and set `STORED_UPLOADS=remote`. Redeploy. The Vercel build requires signed health and clean-file responses. Test a small image in an invited workspace, then confirm a scanner outage blocks new saves in staging. Verify the app's readiness endpoint recovers after restoring service. Repeat the configuration with the separate production instance only after the staging checks pass.

Image originals are limited to 900,000 bytes, product PDFs to 750,000 bytes and remote publication MP4s to 4,000,000 bytes. These limits do not affect local editing or device exports. For larger reels use manual publishing or a [private socket deployment](production.md) supporting up to 25 MB. Publishing still requires its own provider setup and worker.

To suspend uploads, switch to `STORED_UPLOADS=disabled` and redeploy. This preserves existing files. For key rotation, suspend uploads first, replace the key on both ends, recreate the bridge and repeat the checks.
