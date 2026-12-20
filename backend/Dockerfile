FROM rust:1-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src src
COPY migrations migrations
RUN cargo build --locked
RUN strip /app/target/debug/hackathon-api

FROM debian:bookworm-slim
COPY --from=build /app/target/debug/hackathon-api /usr/local/bin/
USER 65534
CMD ["hackathon-api"]
