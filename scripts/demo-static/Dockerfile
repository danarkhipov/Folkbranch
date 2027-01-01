FROM nginx:alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY browser-demo/ /usr/share/nginx/html/browser-demo/
COPY atlas/ /usr/share/nginx/html/atlas/
COPY textures/ /usr/share/nginx/html/textures/
COPY fonts/ /usr/share/nginx/html/fonts/
COPY demo-sw.js /usr/share/nginx/html/demo-sw.js
# Existing Railway VM services may retain the previous Node image's explicit entrypoint.
# This image only serves static files, including when that override is still present.
RUN printf '%s\n' '#!/bin/sh' 'exec nginx -g "daemon off;"' > /usr/local/bin/docker-entrypoint.sh && chmod 755 /usr/local/bin/docker-entrypoint.sh
