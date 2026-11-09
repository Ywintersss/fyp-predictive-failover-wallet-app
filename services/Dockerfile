# fyp/wallet-services (D121): one image for linux/amd64 and linux/arm64.
# Build from the repository root, so contract/ is inside the context:
#   docker build -f services/Dockerfile .
# The command picks what runs: account, transaction, query, notification, db-init, db-reset or self-check.

# Python 3.13.18 on Debian trixie, pinned by index digest (lists linux/amd64 and linux/arm64).
ARG PYTHON_IMAGE=public.ecr.aws/docker/library/python:3.13-slim-trixie@sha256:ae14d4ce8771606477a81446e7ef429edd6762305fc50c84507c1041fa8285d1

# uv 0.12.19, pinned by index digest; only its binary is copied into the builder.
FROM ghcr.io/astral-sh/uv:0.12.19@sha256:04d046b13e60d6bcec73cbc5e1cad25d680dea90c8573340950a0ac2d1aef424 AS uv

FROM ${PYTHON_IMAGE} AS builder
COPY --from=uv /uv /usr/local/bin/uv
# Use the base image's Python, never a downloaded one; write bytecode now so the
# final image never has to; copy files rather than hard-link out of the cache.
ENV UV_PYTHON_DOWNLOADS=never \
    UV_PYTHON=/usr/local/bin/python3.13 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv
WORKDIR /src
COPY contract/ contract/
COPY services/ services/
# Non-editable: the venv holds real copies of wallet_contract and wallet_services,
# so it works without /src (brief Section 6, item 11).
RUN cd services && uv sync --frozen --no-dev --no-editable

FROM ${PYTHON_IMAGE}
RUN groupadd --system --gid 10001 wallet \
 && useradd --system --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin wallet
# Same absolute path as in the builder: the venv's scripts carry absolute shebangs.
COPY --from=builder /opt/venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    WALLET_PORT=8000
USER 10001:10001
EXPOSE 8000
# Exec form: Python is PID 1 and receives SIGTERM. No CMD: the Deployment or Job passes the command.
ENTRYPOINT ["wallet-services"]
