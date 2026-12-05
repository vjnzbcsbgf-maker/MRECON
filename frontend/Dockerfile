FROM rust:1.85-slim AS geoint-wasm
WORKDIR /src
RUN rustup target add wasm32-unknown-unknown
COPY wasm/geoint/Cargo.toml ./Cargo.toml
COPY wasm/geoint/src ./src
RUN cargo build --release --target wasm32-unknown-unknown

FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN mkdir -p public
COPY --from=geoint-wasm /src/target/wasm32-unknown-unknown/release/mrecon_geoint.wasm ./public/mrecon_geoint.wasm
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
