# Upstream CI tests Node 20.x and 22.x; use the newer supported LTS line.
# The institution's rootless Docker route cannot reach Docker Hub directly.
FROM docker.m.daocloud.io/library/node:22-bookworm

ARG DEBIAN_FRONTEND=noninteractive
ARG PANDOC_VERSION=2.19.2
ARG DEBIAN_MIRROR=https://mirrors.tuna.tsinghua.edu.cn

ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium \
    PUPPETEER_SKIP_DOWNLOAD=true \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN sed -i "s|http://deb.debian.org/debian|${DEBIAN_MIRROR}/debian|g; s|http://deb.debian.org/debian-security|${DEBIAN_MIRROR}/debian-security|g" \
      /etc/apt/sources.list.d/debian.sources \
 && apt-get -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30 \
      -o Acquire::Retries=3 update \
 && apt-get -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30 \
      -o Acquire::Retries=3 install --no-install-recommends -y \
      ca-certificates \
      curl \
      fontconfig \
      fonts-noto-cjk \
      python3 \
      python3-pip \
      python3-venv \
      r-base \
      r-cran-ggplot2 \
      r-cran-knitr \
      chromium \
      chromium-sandbox \
      texlive-base \
      texlive-bibtex-extra \
      texlive-fonts-recommended \
      texlive-latex-base \
      texlive-latex-extra \
      texlive-lang-chinese \
      texlive-xetex \
 && curl --fail --location --retry 3 --retry-delay 2 --connect-timeout 20 --max-time 300 \
      --output /tmp/pandoc.deb \
      "https://github.com/jgm/pandoc/releases/download/${PANDOC_VERSION}/pandoc-${PANDOC_VERSION}-1-amd64.deb" \
 && dpkg -i /tmp/pandoc.deb \
 && rm /tmp/pandoc.deb \
 && apt-get clean \
 && rm -rf /var/lib/apt/lists/*

# Kept separate so additions needed by individual upstream R examples do not
# invalidate the much larger Chromium/TeX base layer.
RUN apt-get update \
 && apt-get install --no-install-recommends -y \
      lmodern \
      poppler-utils \
      python3-ipykernel \
      python3-jupyter-client \
      python3-matplotlib \
      r-cran-jsonlite \
      r-cran-svglite \
 && apt-get clean \
 && rm -rf /var/lib/apt/lists/*

COPY docker/verify-environment.sh /usr/local/bin/verify-living-papers-environment
RUN chmod +x /usr/local/bin/verify-living-papers-environment

WORKDIR /workspace
CMD ["bash", "-lc", "if [ -f edge/package.json ]; then npm --prefix edge start; else tail -f /dev/null; fi"]

