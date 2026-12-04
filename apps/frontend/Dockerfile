# Etapa 1: Preparación de estáticos
FROM alpine:3.20 AS builder
WORKDIR /build
COPY index.html nginx.conf ./

# Etapa 2: Nginx sin privilegios (usuario no root, puerto 8080)
FROM nginx:1.27-alpine
COPY --from=builder /build/index.html /usr/share/nginx/html/index.html
COPY --from=builder /build/nginx.conf /etc/nginx/conf.d/default.conf

RUN sed -i 's|/run/nginx.pid|/tmp/nginx.pid|g' /etc/nginx/nginx.conf && \
    chown -R nginx:nginx /usr/share/nginx/html /var/cache/nginx /var/log/nginx /etc/nginx/conf.d

USER 101
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
