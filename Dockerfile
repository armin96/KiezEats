FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY client/package.json client/package-lock.json ./client/
COPY server/package.json server/package-lock.json ./server/

RUN npm --prefix client ci && npm --prefix server ci

COPY client ./client
COPY server ./server

RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3200

COPY --from=builder /app/server/package.json /app/server/package-lock.json ./server/
RUN npm --prefix server ci --omit=dev

COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

EXPOSE 3200
CMD ["node", "server/dist/server.js"]
