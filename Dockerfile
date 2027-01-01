FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
WORKDIR /app
# Compiles better-sqlite3 when no prebuilt binary matches the platform.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
COPY scripts ./scripts
RUN pnpm install --frozen-lockfile
COPY . .
# Building the image sends Next.js nothing about whoever builds it.
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=3000 HOSTNAME=0.0.0.0
# Measured on a family of 1000: about a third less memory, with no slower answers. The ceiling of the heap is set at start
# from the memory the container is given (docker-entrypoint.sh).
ENV MALLOC_ARENA_MAX=2 MALLOC_TRIM_THRESHOLD_=65536 MALLOC_MMAP_THRESHOLD_=65536 NODE_OPTIONS="--max-semi-space-size=4"
COPY --chown=node:node --from=build /app/.next/standalone ./
COPY --chown=node:node --from=build /app/.next/static ./.next/static
# The speech runtime's large file comes from its CDN when someone turns speech on: this copy is only a leftover of the build.
RUN rm -f .next/static/media/ort-wasm*.wasm
COPY --chown=node:node --from=build /app/public ./public
COPY --chown=node:node --from=build /app/drizzle ./drizzle
# The licence of the app, and of what others made that ships in it (written by the build: scripts/third-party-notices.mjs).
COPY --chown=node:node LICENSE ./LICENSE
COPY --chown=node:node --from=build /app/public/third-party-notices.txt ./THIRD_PARTY_NOTICES.txt
COPY --chown=node:node scripts/folkbranch.mjs scripts/grant-token.mjs ./
# The public demo's router (docs/DEMO.md) runs from this same image with the start command `node demo/router.mjs`; a normal start never reads it.
COPY --chown=node:node demo ./demo
# The one file of lib/ the router reads as it is: the languages the app speaks.
COPY --chown=node:node lib/languages.ts ./lib/languages.ts
# The standalone build keeps the driver out of sight; the server commands need to find it, and the build fails if they cannot.
RUN cd node_modules && ln -s .pnpm/better-sqlite3@*/node_modules/better-sqlite3 better-sqlite3 && cd .. && node -e "require('better-sqlite3')"
# The folder is made here so a new Docker volume inherits it. Railway refuses a VOLUME line, so the volume is declared where the app is run.
RUN mkdir -p /data && chown node:node /data
# Starts as root only to hand the volume over; the app itself runs as node. Whatever goes wrong inside stays inside.
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
ENTRYPOINT ["docker-entrypoint.sh"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=180s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
