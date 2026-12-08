#!/usr/bin/env bash
set -euo pipefail

node -v
pandoc -v | head -n 2
pdflatex -version | head -n 1
bibtex --version | head -n 1
xelatex -version | head -n 1
Rscript -e 'library(knitr); cat(paste0("knitr ", as.character(packageVersion("knitr")), "\\n"))'
chromium --version
python3 --version

