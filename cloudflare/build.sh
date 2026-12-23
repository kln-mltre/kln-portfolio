#!/bin/sh
# Writes dist/, the folder Cloudflare publishes. An allow list: a file added to the repository is
# not published until it is named here.
set -eu
cd "$(dirname "$0")/.."
rm -rf dist
mkdir dist
cp -R index.html kylian-malartre-resume.pdf css fonts img js supabase-audits vendor dist/
cp cloudflare/_headers dist/
