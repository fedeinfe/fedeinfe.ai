FROM node:24-alpine AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

FROM deps AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# The pages are static files; Node serves them and answers the booking endpoints.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=80
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/package.json /app/server.mjs ./
COPY --from=build /app/dist ./dist
# The School keeps its database and lessons here. A volume mounted on it takes this owner, so the server can write.
RUN mkdir -p /data/content && chown -R node:node /data
USER node
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
CMD ["node", "server.mjs"]
