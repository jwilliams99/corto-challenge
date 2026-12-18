FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
COPY api/package.json api/package.json
COPY ui/package.json ui/package.json
COPY shared/package.json shared/package.json
RUN npm ci

COPY tsconfig.json ./
COPY api ./api
COPY ui ./ui
COPY shared ./shared
RUN npm run typecheck && npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/api ./api
COPY --from=build /app/ui/out ./ui/out
COPY --from=build /app/shared ./shared
USER node
EXPOSE 3000
CMD ["node", "api/src/server.ts"]
