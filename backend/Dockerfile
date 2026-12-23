# --- 1. Install everything and compile the TypeScript ---
FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# --- 2. Production dependencies only ---
FROM node:26-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# # --- 3. The image we run ---
# FROM node:22-bookworm-slim AS runtime
# ENV NODE_ENV=production
# LABEL org.opencontainers.image.source="https://github.com/Raza181261/support_mind"
# WORKDIR /app
# COPY --from=deps /app/node_modules ./node_modules
# COPY --from=build /app/dist ./dist
# COPY migrations ./migrations
# COPY package.json ./
# USER node
# EXPOSE 5000
# # This is the API. The worker and the migration job use the same image with another command (docker-compose.yml).
# CMD ["node", "dist/server.js"]

# --- 3. The image we run ---
FROM node:26-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"

LABEL org.opencontainers.image.source="https://github.com/Raza181261/support_mind"

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY migrations ./migrations
COPY package.json ./

USER node

EXPOSE 5000

CMD ["node", "dist/server.js"]