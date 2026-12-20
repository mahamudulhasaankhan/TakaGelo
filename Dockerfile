# Build backend binary file
FROM golang:1.27.4-alpine3.24 AS be-builder
ARG RELEASE_BUILD
ARG BUILD_PIPELINE
ARG BUILD_UNIXTIME
ARG BUILD_DATE
ARG CHECK_3RD_API
ARG SKIP_TESTS
ENV RELEASE_BUILD=$RELEASE_BUILD
ENV BUILD_PIPELINE=$BUILD_PIPELINE
ENV BUILD_UNIXTIME=$BUILD_UNIXTIME
ENV BUILD_DATE=$BUILD_DATE
ENV CHECK_3RD_API=$CHECK_3RD_API
ENV SKIP_TESTS=$SKIP_TESTS
WORKDIR /go/src/github.com/mayswind/TakaGelo
COPY . .
RUN docker/backend-build-pre-setup.sh
RUN apk add git gcc g++ libc-dev
RUN ./build.sh backend

# Build frontend files
FROM --platform=$BUILDPLATFORM node:26.13.1-alpine3.24 AS fe-builder
ARG RELEASE_BUILD
ARG BUILD_PIPELINE
ARG BUILD_UNIXTIME
ARG BUILD_DATE
ARG BUILD_NODE_OPTIONS
ENV RELEASE_BUILD=$RELEASE_BUILD
ENV BUILD_PIPELINE=$BUILD_PIPELINE
ENV BUILD_UNIXTIME=$BUILD_UNIXTIME
ENV BUILD_DATE=$BUILD_DATE
ENV NODE_OPTIONS=$BUILD_NODE_OPTIONS
WORKDIR /go/src/github.com/mayswind/TakaGelo
COPY . .
RUN docker/frontend-build-pre-setup.sh
RUN apk add git
RUN ./build.sh frontend

# Package docker image
FROM alpine:3.24.4
LABEL maintainer="MaysWind <i@mayswind.net>"
RUN addgroup -S -g 1000 TakaGelo && adduser -S -G TakaGelo -u 1000 TakaGelo
RUN apk --no-cache add tzdata
COPY docker/docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh
RUN mkdir -p /TakaGelo && chown 1000:1000 /TakaGelo \
  && mkdir -p /TakaGelo/data && chown 1000:1000 /TakaGelo/data \
  && mkdir -p /TakaGelo/log && chown 1000:1000 /TakaGelo/log \
  && mkdir -p /TakaGelo/storage && chown 1000:1000 /TakaGelo/storage
WORKDIR /TakaGelo
COPY --from=be-builder --chown=1000:1000 /go/src/github.com/mayswind/TakaGelo/TakaGelo /TakaGelo/TakaGelo
COPY --from=fe-builder --chown=1000:1000 /go/src/github.com/mayswind/TakaGelo/dist /TakaGelo/public
COPY --chown=1000:1000 conf /TakaGelo/conf
COPY --chown=1000:1000 templates /TakaGelo/templates
COPY --chown=1000:1000 LICENSE /TakaGelo/LICENSE
USER 1000:1000
EXPOSE 8080
ENTRYPOINT ["/docker-entrypoint.sh"]
