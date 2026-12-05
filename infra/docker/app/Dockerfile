# syntax=docker/dockerfile:1@sha256:4edf897a3ffa55b89f906fc8cc78afdb3f1834cc9c7083565e611a8a7d5fe99e
# Production image for the Pequeverso assistant backoffice (docs/deployment-contract.md).
# One image, two commands: `node server.js` (default) and `node scripts/db-migrate.ts` (one-shot
# migrations, run by the operator before starting a release that needs them).
# Base pinned by digest (node 24.22.0, Debian trixie slim, linux/amd64 verified).
FROM node:24.22.3-trixie-slim@sha256:4d00acb4bcc42c454c4eb801526f7ad7f772ea3bd4fd168c5cc2e384abcbb9d4 AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
# No dependency needs an install script (verified in package-lock.json); never run them.
RUN --mount=type=cache,target=/root/.npm,sharing=locked npm ci --ignore-scripts --no-audit --no-fund
COPY next.config.ts next-env.d.ts tsconfig.json postcss.config.json ./
COPY src ./src
COPY public ./public
# `next build` type-checks with the project-local TypeScript 7 CLI; tests are excluded from the image.
RUN npx next build --webpack

# Signed Debian security patch not yet present in the pinned distroless base (libssl3t64
# CVE-2026-124709, CVE-2026-107494; base ships 3.5.9-1~deb13u1). The runtime has no apt or shell, so
# install the exact fixed package here and copy its files plus dpkg metadata into the runtime. Drop
# this stage, and the two COPY lines in the runtime, once the base digest ships libssl3t64 3.5.10.
FROM node:24.22.3-trixie-slim@sha256:4d00acb4bcc42c454c4eb801526f7ad7f772ea3bd4fd168c5cc2e384abcbb9d4 AS libssl
RUN apt-get -o Acquire::Retries=2 -o Acquire::http::Timeout=30 update \
    && apt-get install -y --no-install-recommends libssl3t64=3.5.10-1~deb13u1 \
    && rm -rf /var/lib/apt/lists/*
# Stage the package payload (regular files only) and a distroless-style status.d entry (no Status line).
RUN set -eu; \
    mkdir -p /patched/var/lib/dpkg/status.d; \
    dpkg -L libssl3t64 > /tmp/files.txt; \
    while read -r f; do \
        if [ -f "$f" ] || [ -L "$f" ]; then cp --parents -P "$f" /patched; fi; \
    done < /tmp/files.txt; \
    dpkg-query -s libssl3t64 > /tmp/status.txt; \
    grep -v '^Status:' /tmp/status.txt > /patched/var/lib/dpkg/status.d/libssl3t64; \
    cp /var/lib/dpkg/info/libssl3t64:amd64.md5sums /patched/var/lib/dpkg/status.d/libssl3t64.md5sums

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:8beef58914f2d015cc01f24e8b004761363b7613163049cb7b751eb475cfe5a7 AS runtime
# Not secret (provenance records build args). ARGs do not cross stages, so both are declared here.
ARG SERVICE_REVISION=unknown
ARG VERSION=0.0.0-dev
LABEL org.opencontainers.image.title="pequeverso-backoffice" \
      org.opencontainers.image.source="https://github.com/gonzalomartinperez/pequeverso-backoffice" \
      org.opencontainers.image.description="Pequeverso private backoffice (access and assistant operations)" \
      org.opencontainers.image.documentation="https://github.com/gonzalomartinperez/pequeverso-backoffice/tree/main/docs" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${SERVICE_REVISION}"
WORKDIR /app
ENV PATH=/nodejs/bin:/usr/local/bin:/usr/bin:/bin
ENV NODE_ENV=production BACKOFFICE_ENVIRONMENT=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
ENV SERVICE_REVISION=${SERVICE_REVISION} VERSION=${VERSION}
# Patched libssl3t64 (see the libssl stage); replaces the base copy and its dpkg metadata.
COPY --from=libssl /patched/usr/ /usr/
COPY --from=libssl /patched/var/lib/dpkg/status.d/ /var/lib/dpkg/status.d/
COPY --chown=65532:65532 LICENSE NOTICE.md THIRD_PARTY_NOTICES.md ./
COPY --from=build --chown=65532:65532 /app/.next/standalone ./
COPY --from=build --chown=65532:65532 /app/.next/static ./.next/static
COPY --from=build --chown=65532:65532 /app/public ./public
# Migrations: the runner needs only Node and `pg` (already traced into the standalone output).
COPY --chown=65532:65532 migrations ./migrations
COPY --chown=65532:65532 scripts/db-migrate.ts ./scripts/db-migrate.ts
USER 65532:65532
ENTRYPOINT []
EXPOSE 3000
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz',{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
