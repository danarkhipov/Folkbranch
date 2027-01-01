# The folkbranch.com site: static pages behind nginx. Deploy from this folder:
#   railway up --project <project> --environment production --service landing --ci
FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/site.conf
COPY site/ /usr/share/nginx/html/
COPY --chmod=755 40-analytics.sh /docker-entrypoint.d/40-analytics.sh
