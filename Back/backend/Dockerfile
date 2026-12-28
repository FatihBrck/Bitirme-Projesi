FROM node:24-bookworm-slim AS web
WORKDIR /build
COPY App/package*.json ./
RUN npm ci --no-audit --no-fund
COPY App/ ./
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
COPY Back/backend/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY Back/backend/src ./src
COPY --from=web /build/dist ./public
ENV STATIC_ROOT=/app/public PORT=3100 MEDIA_ROOT=/data/media
EXPOSE 3100
CMD ["node","src/server.js"]
