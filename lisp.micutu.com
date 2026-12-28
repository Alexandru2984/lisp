# Deployed Lisp vhost. Requires the existing host Cloudflare real-IP/allow map
# and deploy/lisp-rate-limit.conf in the http context. Application owns CSP,
# cache policy and browser headers; do not inject analytics into private pages.
server {
    listen 80;
    listen [::]:80;
    server_name lisp.micutu.com;

    access_log /var/log/nginx/lisp-canary.access.log combined_private;
    access_log /var/log/nginx/vhost-access.log vhost_extended;
    error_log /var/log/nginx/lisp-canary.error.log warn;
    location ^~ /.well-known/acme-challenge/ {
        root /var/www/letsencrypt;
        default_type "text/plain";
        try_files $uri =404;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name lisp.micutu.com;

    access_log /var/log/nginx/lisp-canary.access.log combined_private;
    access_log /var/log/nginx/vhost-access.log vhost_extended;
    error_log /var/log/nginx/lisp-canary.error.log warn;
    server_tokens off;
    client_max_body_size 32k;
    client_body_timeout 10s;
    limit_req zone=lisp_requests burst=40 nodelay;
    limit_req_status 429;
    limit_conn lisp_connections 12;
    limit_conn lisp_total 64;
    limit_conn_status 429;

    set $lisp_origin_allowed $from_cloudflare_origin;
    if ($lisp_origin_allowed = 0) {
        return 403;
    }

    ssl_certificate /etc/letsencrypt/live/lisp.micutu.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/lisp.micutu.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:lisp_canary_tls:10m;
    ssl_session_timeout 1d;
    ssl_session_tickets off;



    location / {
        proxy_pass http://127.0.0.1:8093;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header CF-Connecting-IP "";
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 15s;
        proxy_connect_timeout 10s;
        proxy_send_timeout 15s;
    }

    location ~ /\.(?!well-known).* {
        deny all;
        access_log off;
        log_not_found off;
    }

}
