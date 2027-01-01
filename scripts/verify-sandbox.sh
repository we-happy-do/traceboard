#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo '用法：npm run verify:sandbox -- [--dry-run] [--export-evidence] [--skip-build | -- 命令 参数...]'
  echo '默认运行完整 verify。--dry-run 仅预览；--export-evidence 允许写回 test-results/evidence。'
}

dry=0 export_evidence=0 skip_build=0
while (( $# )); do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --dry-run) dry=1 ;;
    --export-evidence) export_evidence=1 ;;
    --skip-build) skip_build=1 ;;
    --) shift; (( $# && !skip_build )) || { usage >&2; exit 2; }; break ;;
    *) usage >&2; exit 2 ;;
  esac
  shift
done

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
repo_root=$(pwd -P)
full=0
if (( ! $# )); then
  set -- bash scripts/verify.sh
  if (( skip_build )); then set -- "$@" --skip-build; else full=1; fi
fi

node_bin=$("${NODE24_BIN:+$NODE24_BIN/}node" -p 'process.execPath')
node_root=$(dirname "$(dirname "$node_bin")")
pg_bin=/usr/bin
if command -v pg_config >/dev/null; then pg_bin=$(pg_config --bindir); fi
if (( !dry )); then
  [[ $("$node_bin" -v) == v24.* ]] || { echo '需要 Node.js 24' >&2; exit 1; }
  command -v bwrap >/dev/null || { echo '需要安装 bubblewrap' >&2; exit 1; }
  for tool in initdb pg_ctl createdb postgres; do
    [[ -x "$pg_bin/$tool" ]] || { echo "缺少 PostgreSQL 工具 $pg_bin/$tool" >&2; exit 1; }
  done
fi

cluster=postgresql://kanban_test:local_test_only@127.0.0.1:55433
args=(bwrap --unshare-user --unshare-pid --unshare-ipc --unshare-uts --unshare-net
  --die-with-parent --new-session --clearenv
  --proc /proc --dev /dev --tmpfs /tmp --tmpfs /dev/shm --tmpfs /run
  --dir /tmp/sandbox-home --setenv HOME /tmp/sandbox-home --setenv LANG C.UTF-8
  --setenv PATH "/opt/node24/bin:$pg_bin:/usr/bin:/bin"
  --setenv TEST_DATABASE_URL "$cluster/kanban_test" --setenv DATABASE_URL "$cluster/postgres"
  --setenv APP_BASE_URL http://127.0.0.1:3000
  --setenv TEAM_KANBAN_TEST_LOCK_HELD 1 --setenv TEAM_KANBAN_SKIP_DOCKER_DB 1)

for path in /usr /bin /lib /lib64 /etc/{passwd,group,nsswitch.conf,hosts,localtime,fonts,ld.so.cache}; do
  if [[ -e $path ]]; then args+=(--ro-bind "$path" "$path"); fi
done
args+=(--ro-bind "$node_root" /opt/node24)
for cache in .cache/ms-playwright .local/share/fonts; do
  if [[ -d $HOME/$cache && ! -L $HOME/$cache ]]; then
    args+=(--ro-bind "$HOME/$cache" "/tmp/sandbox-home/$cache")
  fi
done

args+=(--overlay-src "$repo_root" --tmp-overlay /workspace --chdir /workspace)
for dir in .factory .worktrees; do
  if [[ -d $dir && ! -L $dir ]]; then args+=(--tmpfs "/workspace/$dir"); fi
done
for file in .env .env.* .config.json config.json; do
  case "$file" in *.example|*.sample) continue ;; esac
  if [[ -f $file && ! -L $file ]]; then args+=(--ro-bind /dev/null "/workspace/$file"); fi
done
if (( export_evidence )); then
  if [[ -L test-results || -L test-results/evidence ]]; then
    echo '证据目录不能是符号链接' >&2
    exit 2
  fi
  if (( !dry )); then mkdir -p test-results/evidence; fi
  args+=(--bind "$repo_root/test-results/evidence" /workspace/test-results/evidence)
fi

args+=(-- bash -euo pipefail -c '
  rm -f .next/dev/lock
  initdb -D /tmp/pgdata -U kanban_test --auth=trust --encoding=UTF8 --locale=C.UTF-8 --no-sync
  pg_ctl -D /tmp/pgdata -l /tmp/postgres.log -o "-h 127.0.0.1 -p 55433 -k /tmp -F -c synchronous_commit=off" -w start
  createdb -h 127.0.0.1 -p 55433 -U kanban_test kanban_test
  exec "$@"
' _ "$@")
if (( dry )); then
  printf '%q ' "${args[@]}"
  echo
  exit 0
fi
if (( !full )) || ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  exec "${args[@]}"
fi

# 与 verify.sh 一致，用临时索引计入未暂存和未跟踪文件。
tmp_idx=$(mktemp)
trap 'rm -f "$tmp_idx"' EXIT
working_tree() {
  local index
  index=$(git rev-parse --git-path index) || return 1
  if [[ -f $index ]]; then
    cp "$index" "$tmp_idx" || return 1
  else
    GIT_INDEX_FILE="$tmp_idx" git read-tree --empty || return 1
  fi
  GIT_INDEX_FILE="$tmp_idx" git add -A || return 1
  GIT_INDEX_FILE="$tmp_idx" git write-tree
}
before=$(working_tree)
"${args[@]}"
after=$(working_tree)
if [[ $before != "$after" ]]; then
  echo '验证期间工作树发生变化，未写入验证印章' >&2
  exit 1
fi
printf '%s\n' "$after" > "$(git rev-parse --git-path verify-pass-tree)"
