# syntax=docker/dockerfile:1

# Production dependencies only, exactly as in the lockfile. No install scripts are needed
# (the only one is a usage report of a documentation dependency).
FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force

FROM node:24-bookworm-slim
ARG VERSION=dev
LABEL org.opencontainers.image.title="Fortlet server" \
      org.opencontainers.image.description="Delivers pages published from a content source, rendered with a template set" \
      org.opencontainers.image.source="https://github.com/dwenzel/fe-server" \
      org.opencontainers.image.licenses="GPL-2.0-or-later" \
      org.opencontainers.image.version="${VERSION}"

WORKDIR /app
# The application belongs to root and is read-only for the server's user
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json ./
COPY src/ ./src/
# Optional template engines are copied here by a derived image, from a build stage that installs them
COPY engines/package.json ./engines/
COPY templates/ ./templates/
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/fortlet-entrypoint

# No package manager in the image: the server does not need one, and npm brings its own
# dependencies with known vulnerabilities. A derived image installs optional engines in a build
# stage of its own and copies engines/ in (see documentation/operators/container.md).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Content database and files live in /data; the template set is expected at /srv/set
RUN mkdir -p /data /srv && chown node:node /data
ENV NODE_ENV=production \
    PORT=8080 \
    CONTENT_DATABASE=/data/content.sqlite \
    FILES_DIRECTORY=/data/files
VOLUME /data

USER node
EXPOSE 8080

# Asks the public health endpoint; the image has no curl
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --start-interval=2s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/api/v1/health').then(r => process.exit(r.status === 200 ? 0 : 1), () => process.exit(1))"]

ENTRYPOINT ["fortlet-entrypoint"]
