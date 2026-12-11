# syntax=docker/dockerfile:1.7

# Stage 1: Build static SPA bundle
FROM node:25-alpine AS builder
WORKDIR /app

# Install dependencies first with BuildKit npm cache mount so source edits never re-install.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

# Copy build configuration before source so config-only layers stay cacheable.
COPY index.html tsconfig.json vite.config.ts tailwind.config.ts postcss.config.js ./
COPY src ./src

RUN npm run build

# Stage 2: Serve SPA & reverse-proxy OvertCMS Core API planes
FROM nginx:1.31-alpine AS runner
# Core origin, read at container start (nginx envsubst template). Override with -e OVERTCMS_API_URL=...
ENV OVERTCMS_API_URL=http://overt-cms-core:8080

COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=builder /app/dist /usr/share/nginx/html
COPY LICENSE NOTICE /usr/share/licenses/overtcms-admin-default/

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
