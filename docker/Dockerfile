# Based on editly/Dockerfile (headless-gl + canvas build deps), extended with the test harness toolchain.
FROM node:22-bookworm

ENV DEBIAN_FRONTEND=noninteractive \
    QC_IN_DOCKER=1

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    build-essential \
    libcairo2-dev \
    libgif-dev \
    libgl1-mesa-dev \
    libglew-dev \
    libglu1-mesa-dev \
    libjpeg-dev \
    libpango1.0-dev \
    librsvg2-dev \
    libxi-dev \
    pkg-config \
    python-is-python3 \
    ffmpeg \
    dumb-init \
    xvfb \
    xauth \
    git \
  && rm -rf /var/lib/apt/lists/* /var/cache/apt/*

RUN npm install -g pnpm@12.6.0

WORKDIR /app

# Editly dependencies (native canvas/gl are compiled here; source is bind-mounted at runtime)
COPY editly/package.json editly/
RUN cd editly && npm install --no-fund --no-audit --ignore-scripts \
  && npm rebuild canvas gl

# Test harness dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts && pnpm rebuild esbuild sharp

RUN git config --system --add safe.directory "*"

COPY docker/entrypoint.sh /usr/local/bin/qc-entrypoint
RUN chmod +x /usr/local/bin/qc-entrypoint

ENTRYPOINT ["/usr/bin/dumb-init", "--", "qc-entrypoint"]
CMD ["model"]
