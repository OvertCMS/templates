# syntax=docker/dockerfile:1.7
#
# One-shot init image for compose/stack.compose.yml. It reuses the Core binary from the
# official image (static, CGO-free) on Alpine so the bootstrap script has a shell and jq.

ARG CORE_IMAGE=ghcr.io/overtcms/overt-cms-core:0.1.0
FROM ${CORE_IMAGE} AS core

FROM alpine:3.22
RUN apk add --no-cache jq \
 && mkdir -p /data/media \
 && chown -R 65532:65532 /data \
 && chmod 0700 /data /data/media
COPY --from=core /overtcms /usr/local/bin/overtcms
COPY --chmod=0755 bootstrap.sh /usr/local/bin/overtcms-bootstrap
# Same uid as Core's distroless nonroot user, so Core can write the database this creates.
USER 65532:65532
WORKDIR /data
ENTRYPOINT ["/usr/local/bin/overtcms-bootstrap"]
