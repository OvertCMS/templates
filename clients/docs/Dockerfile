# syntax=docker/dockerfile:1.7
#
# Two targets:
#   static (default)  Builds the site at image build time against OVERTCMS_URL and serves dist/ with nginx.
#                       docker build --build-arg OVERTCMS_URL=https://cms.example.com -t acme-docs .
#   live              Builds when the container starts, then serves the result. Used by the compose stack,
#                       where Core starts next to the site and is not reachable at image build time.
#                       docker build --target live -t acme-docs-live .
#
# Brand settings live in src/site.config.ts. To pass SITE_* or OVERTCMS_* values without baking them
# into image layers, mount your .env as a build secret:
#   docker build --secret id=env,src=.env -t acme-docs .

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

FROM deps AS source
COPY astro.config.mjs tsconfig.json ./
COPY public ./public
COPY schema ./schema
COPY scripts ./scripts
COPY src ./src

FROM source AS live
ENV OVERTCMS_URL=http://core:8080 \
    HOST=0.0.0.0 \
    PORT=4321
COPY docker/live-entrypoint.sh /usr/local/bin/live-entrypoint
RUN chmod 0755 /usr/local/bin/live-entrypoint && chown -R node:node /app
USER node
EXPOSE 4321
ENTRYPOINT ["/usr/local/bin/live-entrypoint"]

FROM source AS builder
# Build args win over the mounted .env; empty ones are dropped so the .env value (or the
# default in src/site.config.ts / src/lib/config.ts) applies instead.
ARG OVERTCMS_URL
ARG OVERTCMS_DELIVERY_URL
ARG SITE_URL
ARG SITE_NAME
RUN --mount=type=secret,id=env,target=/app/.env,required=false \
    for v in OVERTCMS_URL OVERTCMS_DELIVERY_URL SITE_URL SITE_NAME; do \
      eval "[ -n \"\${$v}\" ] || unset $v"; \
    done \
 && npm run build \
 && mv dist/_overtcms-redirects.conf /tmp/overtcms-redirects.conf

FROM nginx:1.31-alpine AS static
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /tmp/overtcms-redirects.conf /etc/nginx/overtcms-redirects.conf
COPY --from=builder /app/dist /usr/share/nginx/html
COPY LICENSE NOTICE /usr/share/licenses/overtcms-client-docs/
EXPOSE 80
