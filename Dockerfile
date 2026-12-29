FROM node:24-slim AS build
WORKDIR /site
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY admin admin
COPY app/pictures.js app/
COPY app/static/prose.css app/static/
RUN npm run admin

FROM node:24-slim AS deps
WORKDIR /site
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:24-slim
WORKDIR /site
ENV NODE_ENV=production DATA_DIR=/data
RUN install -d -o node -g node /data
COPY package.json ./
COPY app app
COPY --from=deps /site/node_modules node_modules
COPY --from=build /site/app/static/admin app/static/admin
USER node
CMD ["node", "app/server.js"]
