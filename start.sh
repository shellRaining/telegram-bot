#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# 在家目录后台启动 opencode serve
echo "Starting opencode server in $HOME..."
cd "$HOME"
opencode serve --port 4096 &
OPENCODE_PID=$!
echo "OpenCode server started (pid $OPENCODE_PID)"

# 等待 server 就绪
echo "Waiting for OpenCode server to be ready..."
for i in $(seq 1 10); do
	if curl -sf http://localhost:4096/global/health >/dev/null 2>&1; then
		echo "OpenCode server is ready"
		break
	fi
	if [ "$i" -eq 10 ]; then
		echo "ERROR: OpenCode server did not start in time"
		kill "$OPENCODE_PID" 2>/dev/null
		exit 1
	fi
	sleep 1
done

# 捕获退出信号，关闭 opencode
cleanup() {
	echo ""
	echo "Stopping OpenCode server (pid $OPENCODE_PID)..."
	kill "$OPENCODE_PID" 2>/dev/null
	wait "$OPENCODE_PID" 2>/dev/null
	echo "Done"
}
trap cleanup EXIT INT TERM

# 前台启动 bot
echo "Starting Telegram bot..."
cd "$SCRIPT_DIR"
bun run src/index.ts
