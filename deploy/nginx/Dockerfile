FROM nginx:1.30-alpine
RUN apk add --no-cache openssl
COPY nginx.conf /etc/nginx/nginx.conf
COPY sites.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 certificate.sh /docker-entrypoint.d/40-certificate.sh
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1/healthz || exit 1
