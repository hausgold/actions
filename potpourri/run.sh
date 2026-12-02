#!/usr/bin/env bash
#
# $1    - the target script to run
# stdin - the Github clone token

PROGNAME="$(basename "${0}")"

# Die on any errors, unset variables and failed pipeline members,
# and inherit the ERR trap into subshells
set -eEuo pipefail

# Report the failed command, its line and its exit code on stderr. The
# wrapping action prints the collected stderr as warnings when we fail. We
# print the unexpanded source text of the command, so no secrets end up in
# the log. Failed subshell groups are skipped, because their failed inner
# command was already reported.
#
# $1 - the line number of the failed command
function report-failure()
{
  local code="${?}"

  if [[ "${BASH_COMMAND}" =~ ^\( ]]; then
    return
  fi

  >&2 echo "${PROGNAME}: line ${1}: \`${BASH_COMMAND}\`" \
    "failed with exit code ${code}"
}
trap 'report-failure "${LINENO}"' ERR

if [ -z "${1:-}" ]; then
  >&2 echo 'Execution target ($1) is missing.'
  exit 1
fi

TOKEN=''
read -r TOKEN || true
if [ -z "${TOKEN}" ]; then
  >&2 echo 'Github clone token (stdin) is missing.'
  exit 1
fi

# The Potpourri branch or tag to run, master unless the caller says
# otherwise. The value lands in git arguments, so git checks its shape.
REF="${POTPOURRI_REF:-master}"
if ! git check-ref-format --branch "${REF}" >/dev/null 2>&1; then
  >&2 echo "The Potpourri ref '${REF}' is not a valid ref name."
  exit 1
fi

# Common settings. The clone URL holds no credentials, because Git writes it
# into the config of the cached clone.
APP="${1}"
GIT_URL='https://github.com/hausgold/potpourri.git'
DEST='/opt/hausgold/potpourri'
AUTH="$(printf 'x-access-token:%s' "${TOKEN}" | base64 -w0)"

# Run Git with the clone token as a basic auth header for github.com. The function passes the header through the
# environment of this one Git call, so the token appears neither in the
# process list nor in the Potpourri targets this script runs afterwards.
function git-with-token()
{
  GIT_CONFIG_COUNT=1 \
    GIT_CONFIG_KEY_0='http.https://github.com/.extraheader' \
    GIT_CONFIG_VALUE_0="Authorization: Basic ${AUTH}" \
    git "${@}"
}

# Just clone and build it once and use the cache on subsequent calls
if [ ! -d "${DEST}" ]; then
  # Fetch the potpourri repository (some day Github may
  # allows server-side filtering)
  (
    mkdir -p "${DEST}"
    git-with-token clone \
      --no-checkout \
      --depth=1 \
      --filter=blob:none \
      --branch "${REF}" \
      --single-branch \
      "${GIT_URL}" "${DEST}"
    git-with-token -C "${DEST}" checkout "${REF}"

    # Run the export environment variable helper to export the settings
    make -C "${DEST}" --no-print-directory build-actions
  ) > /dev/null
else
  # We're running on a cached version of Potpourri, so we check for updates
  # and rebuild the scripts when the pull brought new commits, because the
  # built scripts would otherwise be stale
  BEFORE="$(git -C "${DEST}" rev-parse HEAD)"
  git -C "${DEST}" remote set-url origin "${GIT_URL}"
  git-with-token -C "${DEST}" pull

  if [ "${BEFORE}" != "$(git -C "${DEST}" rev-parse HEAD)" ]; then
    echo 'Rebuild the potpourri cache after update..'
    make -C "${DEST}" --no-print-directory build-actions > /dev/null
  fi
fi

# Run the Github Actions pre-prepare script
bash "${DEST}/dist/actions/ci-pre-target"

# Run the target command
bash "${DEST}/dist/actions/${1}"

# Run the Github Actions post-prepare script
bash "${DEST}/dist/actions/ci-post-target"
