# Stage 1: Build API
FROM node:24-bookworm-slim AS api-builder
WORKDIR /app/backend

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

COPY backend/package.json backend/package-lock.json ./
# postinstall runs `prisma generate`, which needs the schema.
COPY backend/prisma ./prisma
RUN npm ci

COPY backend/ .
RUN npm run build

# Stage 2: Build Web
FROM node:24-bookworm-slim AS web-builder
WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

# The /api rewrite is resolved at build time; nginx answers /api first anyway.
ENV API_URL=http://127.0.0.1:3001
ENV NEXT_TELEMETRY_DISABLED=1

COPY frontend/ .
RUN npm run build

# Stage 3: Runner
FROM node:24-bookworm-slim AS runner
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl nginx supervisor \
  && rm -rf /var/lib/apt/lists/*

# API
COPY --from=api-builder /app/backend/package.json ./api/
COPY --from=api-builder /app/backend/node_modules ./api/node_modules
COPY --from=api-builder /app/backend/dist ./api/dist
COPY --from=api-builder /app/backend/prisma ./api/prisma

# Web (Next.js standalone)
COPY --from=web-builder /app/frontend/.next/standalone ./web/
COPY --from=web-builder /app/frontend/.next/static ./web/.next/static
COPY --from=web-builder /app/frontend/public ./web/public

# Config
COPY nginx.conf /etc/nginx/nginx.conf
COPY supervisord.conf /etc/supervisord.conf
COPY docker-entrypoint.sh ./docker-entrypoint.sh

RUN chmod +x ./docker-entrypoint.sh

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV TZ=America/Argentina/Buenos_Aires

EXPOSE 3000

ENTRYPOINT ["./docker-entrypoint.sh"]
