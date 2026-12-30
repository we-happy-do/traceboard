#!/usr/bin/env bash
set -euo pipefail
command -v flock >/dev/null || { echo '需要 flock 才能锁定目标工作树' >&2; exit 1; }
tool=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
unset TEAM_KANBAN_TEST_LOCK_HELD TEAM_KANBAN_TEST_LOCK_FILE NODE_OPTIONS NODE_PATH TSX_TSCONFIG_PATH
common=$(env -i PATH="$PATH" GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 git rev-parse --path-format=absolute --git-common-dir)
[[ "$common" == /*/.git && -d "$common" ]] || exit 1
export TEAM_KANBAN_TEST_LOCK_FILE="$common/test-runtime.lock"
export TEAM_KANBAN_TEST_LOCK_LABEL='TraceBoard 工厂截图'
entry=("$tool/node_modules/.bin/tsx" --tsconfig "$tool/tsconfig.json" "$tool/scripts/factory-ui/main.ts")
before=$("${entry[@]}" --inspect-attempt)
exec bash "$tool/scripts/with-test-lock.sh" "${entry[@]}" "$before"
