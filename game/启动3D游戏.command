#!/usr/bin/env zsh
# One-click macOS offline launcher for EKON — Economic Kinetics of Nations
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

GAME_DIR="$(cd "$(dirname "$0")" && pwd)"
DIST_DIR="${GAME_DIR}/dist"

if [ ! -f "${DIST_DIR}/index.html" ]; then
  echo "[ERROR] dist/index.html not found in ${DIST_DIR}"
  echo "Please run 'npm run build' inside ${GAME_DIR} first."
  printf "Press Enter to exit... "
  read -r _ || true
  exit 1
fi

PORT=4173
while [ "${PORT}" -le 4199 ]; do
  if command -v lsof >/dev/null 2>&1; then
    if ! lsof -iTCP:"${PORT}" -sTCP:LISTEN >/dev/null 2>&1; then
      break
    fi
  elif command -v python3 >/dev/null 2>&1; then
    if python3 -c "import socket,sys; s=socket.socket(); rc=s.connect_ex(('127.0.0.1', ${PORT})); s.close(); sys.exit(0 if rc != 0 else 1)" 2>/dev/null; then
      break
    fi
  else
    break
  fi
  PORT=$((PORT + 1))
done

if [ "${PORT}" -gt 4199 ]; then
  echo "[ERROR] Ports 4173-4199 are all in use."
  exit 2
fi

URL="http://127.0.0.1:${PORT}/"
LAUNCH_URL="${URL}?v=$(date +%s)"

echo "============================================================"
echo "  EKON — ECONOMIC KINETICS OF NATIONS (3D WAR ROOM · OFFLINE)"
echo "============================================================"
echo "  Serving: ${DIST_DIR}"
echo "  URL:     ${URL}"
echo "  游戏内快捷键：1–5 出手牌 | Z 撤回 | R 重开阶段 | Esc 取消"
echo "  Close this terminal window (or press Ctrl+C) to stop."
echo "============================================================"

if [ "${EKON_NO_BROWSER:-0}" != "1" ]; then
  (sleep 0.5 && open "${LAUNCH_URL}") &
fi

if command -v python3 >/dev/null 2>&1; then
  SERVE_ROOT="${DIST_DIR}" SERVE_PORT="${PORT}" exec python3 -c '
import functools, http.server, os

root = os.environ["SERVE_ROOT"]
port = int(os.environ["SERVE_PORT"])

class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".htm": "text/html; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".webp": "image/webp",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".svg": "image/svg+xml",
        ".glb": "model/gltf-binary",
        ".wav": "audio/wav",
        ".mp3": "audio/mpeg",
        ".ogg": "audio/ogg",
        ".md": "text/markdown; charset=utf-8",
        ".pdf": "application/pdf",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }
    def _strip_cond(self):
        for k in ("If-Modified-Since", "If-None-Match"):
            if k in self.headers:
                del self.headers[k]
    def do_GET(self):
        self._strip_cond()
        super().do_GET()
    def do_HEAD(self):
        self._strip_cond()
        super().do_HEAD()
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()
    def handle(self):
        try:
            super().handle()
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass

class S(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

srv = S(("127.0.0.1", port), functools.partial(H, directory=root))
try:
    srv.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    srv.server_close()
'
elif command -v node >/dev/null 2>&1; then
  SERVE_ROOT="${DIST_DIR}" SERVE_PORT="${PORT}" exec node -e '
const http = require("http");
const fs = require("fs");
const path = require("path");
const root = path.resolve(process.env.SERVE_ROOT);
const port = Number(process.env.SERVE_PORT);
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".md": "text/markdown; charset=utf-8",
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
};
http.createServer((req, res) => {
  let urlPath = "/";
  try {
    urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  } catch (e) {
    res.writeHead(400);
    return res.end("Bad Request");
  }
  let filePath = path.resolve(root, "." + urlPath);
  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404);
    return res.end("Not Found");
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0"
  });
  fs.createReadStream(filePath).on("error", () => res.end()).pipe(res);
}).listen(port, "127.0.0.1");
'
else
  echo "[ERROR] Neither python3 nor node was found."
  exit 1
fi
