# syntax=docker/dockerfile:1
FROM node:24-alpine AS toolchain
RUN --mount=type=secret,id=build_ca \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi \
    && npm install --global pnpm@11.25.0
WORKDIR /app

FROM toolchain AS dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json ./apps/web/
COPY packages/config/package.json ./packages/config/
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/database/package.json ./packages/database/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store --mount=type=secret,id=build_ca \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi \
    && pnpm install --frozen-lockfile
COPY packages ./packages

FROM dependencies AS builder
COPY apps/web ./apps/web
COPY turbo.json ./
RUN pnpm build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=builder --chown=node:node /app/apps/web/.output ./.output
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]

FROM dependencies AS migrate
USER node
CMD ["node", "packages/database/src/migrate.ts"]

FROM toolchain AS workspace
RUN --mount=type=secret,id=build_ca \
    if [ -f /run/secrets/build_ca ]; then \
        cat /etc/ssl/certs/ca-certificates.crt /run/secrets/build_ca >/tmp/build-ca.crt; \
        export SSL_CERT_FILE=/tmp/build-ca.crt; \
    fi && apk add --no-cache bash curl git openssh-client && rm -f /tmp/build-ca.crt
CMD ["sleep", "infinity"]

FROM nginx:alpine AS gateway
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY apps/web/public/examples/ /srv/examples/
