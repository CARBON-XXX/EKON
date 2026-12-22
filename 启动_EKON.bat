@echo off
chcp 65001 >nul 2>&1
setlocal EnableExtensions
title EKON - Economic Kinetics of Nations (Local Offline Server)

set "SCRIPT_DIR=%~dp0"
if "%SCRIPT_DIR:~-1%"=="\" set "SCRIPT_DIR=%SCRIPT_DIR:~0,-1%"

echo ==========================================================
echo   EKON - Economic Kinetics of Nations (国家经济动力学)
echo   3D 宏观政策卡牌沙盘 ^& 项目档案 · Windows 便携启动器
echo ==========================================================
echo.

set "DIST_DIR=%SCRIPT_DIR%\game\dist"
if not exist "%DIST_DIR%\index.html" goto :missing_entry
set "EKON_SERVE_DIR=%DIST_DIR%"
set "EKON_HAS_PORTAL=0"
if exist "%SCRIPT_DIR%\index.html" (
  set "EKON_SERVE_DIR=%SCRIPT_DIR%"
  set "EKON_HAS_PORTAL=1"
)

rem Try Python Launcher (py -3), then Python 3, then zero-dependency Node.js
where py >nul 2>&1 && py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 7) else 1)" >nul 2>&1 && goto :run_py
where python >nul 2>&1 && python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 7) else 1)" >nul 2>&1 && goto :run_python
where node >nul 2>&1 && node -v >nul 2>&1 && goto :run_node

echo [ERROR] 未检测到可用的 Python 3 或 Node.js。
echo         请先安装 Python 3 (https://www.python.org) 或 Node.js 后双击重试。
echo.
pause
exit /b 1

:run_py
echo [OK] 使用 Python Launcher (py -3) 启动本地离线 HTTP 服务...
py -3 -c "exec('import functools, http.server, os, socket, sys, threading, time, webbrowser\nroot = os.environ[\'EKON_SERVE_DIR\']\nhas_portal = os.environ.get(\'EKON_HAS_PORTAL\') == \'1\'\nopen_browser = os.environ.get(\'EKON_NO_BROWSER\') != \'1\'\nclass H(http.server.SimpleHTTPRequestHandler):\n    extensions_map = {\n        **http.server.SimpleHTTPRequestHandler.extensions_map,\n        \'.html\': \'text/html; charset=utf-8\',\n        \'.htm\': \'text/html; charset=utf-8\',\n        \'.js\': \'application/javascript; charset=utf-8\',\n        \'.mjs\': \'application/javascript; charset=utf-8\',\n        \'.css\': \'text/css; charset=utf-8\',\n        \'.json\': \'application/json; charset=utf-8\',\n        \'.webp\': \'image/webp\',\n        \'.png\': \'image/png\',\n        \'.jpg\': \'image/jpeg\',\n        \'.jpeg\': \'image/jpeg\',\n        \'.svg\': \'image/svg+xml\',\n        \'.glb\': \'model/gltf-binary\',\n        \'.wav\': \'audio/wav\',\n        \'.mp3\': \'audio/mpeg\',\n        \'.ogg\': \'audio/ogg\',\n        \'.md\': \'text/markdown; charset=utf-8\',\n        \'.pdf\': \'application/pdf\',\n        \'.docx\': \'application/vnd.openxmlformats-officedocument.wordprocessingml.document\',\n    }\n    def _strip_cond(self):\n        for k in (\'If-Modified-Since\', \'If-None-Match\'):\n            if k in self.headers:\n                del self.headers[k]\n    def do_GET(self):\n        self._strip_cond()\n        super().do_GET()\n    def do_HEAD(self):\n        self._strip_cond()\n        super().do_HEAD()\n    def end_headers(self):\n        self.send_header(\'Cache-Control\', \'no-store, no-cache, must-revalidate, max-age=0\')\n        self.send_header(\'Pragma\', \'no-cache\')\n        self.send_header(\'Expires\', \'0\')\n        super().end_headers()\n    def handle(self):\n        try:\n            super().handle()\n        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):\n            pass\nclass S(http.server.ThreadingHTTPServer):\n    allow_reuse_address = False\n    daemon_threads = True\n    def server_bind(self):\n        if hasattr(socket, \'SO_EXCLUSIVEADDRUSE\'):\n            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)\n        super().server_bind()\nsrv = None\nport = 4173\nfor p in range(4173, 4200):\n    probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)\n    probe.settimeout(0.15)\n    busy = (probe.connect_ex((\'127.0.0.1\', p)) == 0)\n    probe.close()\n    if busy:\n        continue\n    try:\n        srv = S((\'127.0.0.1\', p), functools.partial(H, directory=root))\n        port = p\n        break\n    except OSError:\n        continue\nif srv is None:\n    print(\'[ERROR] Ports 4173-4199 are all in use.\', flush=True)\n    sys.exit(2)\nurl = f\'http://127.0.0.1:{port}/\'\nlaunch_url = f\'{url}?v={int(time.time())}\'\nprint(f\'服务目录：{root}\', flush=True)\nprint(f\'启动地址：{url}\', flush=True)\nif has_portal:\n    print(f\'沙盘直达：{url}game/dist/index.html\', flush=True)\nprint(\'\', flush=True)\nprint(\'提示：关闭本窗口或按 Ctrl+C 即可停止本地服务。\', flush=True)\nprint(\'==========================================================\', flush=True)\nif open_browser:\n    def launch():\n        try:\n            os.startfile(launch_url)\n        except Exception:\n            webbrowser.open(launch_url)\n    threading.Timer(0.35, launch).start()\ntry:\n    srv.serve_forever()\nexcept KeyboardInterrupt:\n    pass\nfinally:\n    srv.server_close()')"
goto :after_server

:run_python
echo [OK] 使用 Python 3 启动本地离线 HTTP 服务...
python -c "exec('import functools, http.server, os, socket, sys, threading, time, webbrowser\nroot = os.environ[\'EKON_SERVE_DIR\']\nhas_portal = os.environ.get(\'EKON_HAS_PORTAL\') == \'1\'\nopen_browser = os.environ.get(\'EKON_NO_BROWSER\') != \'1\'\nclass H(http.server.SimpleHTTPRequestHandler):\n    extensions_map = {\n        **http.server.SimpleHTTPRequestHandler.extensions_map,\n        \'.html\': \'text/html; charset=utf-8\',\n        \'.htm\': \'text/html; charset=utf-8\',\n        \'.js\': \'application/javascript; charset=utf-8\',\n        \'.mjs\': \'application/javascript; charset=utf-8\',\n        \'.css\': \'text/css; charset=utf-8\',\n        \'.json\': \'application/json; charset=utf-8\',\n        \'.webp\': \'image/webp\',\n        \'.png\': \'image/png\',\n        \'.jpg\': \'image/jpeg\',\n        \'.jpeg\': \'image/jpeg\',\n        \'.svg\': \'image/svg+xml\',\n        \'.glb\': \'model/gltf-binary\',\n        \'.wav\': \'audio/wav\',\n        \'.mp3\': \'audio/mpeg\',\n        \'.ogg\': \'audio/ogg\',\n        \'.md\': \'text/markdown; charset=utf-8\',\n        \'.pdf\': \'application/pdf\',\n        \'.docx\': \'application/vnd.openxmlformats-officedocument.wordprocessingml.document\',\n    }\n    def _strip_cond(self):\n        for k in (\'If-Modified-Since\', \'If-None-Match\'):\n            if k in self.headers:\n                del self.headers[k]\n    def do_GET(self):\n        self._strip_cond()\n        super().do_GET()\n    def do_HEAD(self):\n        self._strip_cond()\n        super().do_HEAD()\n    def end_headers(self):\n        self.send_header(\'Cache-Control\', \'no-store, no-cache, must-revalidate, max-age=0\')\n        self.send_header(\'Pragma\', \'no-cache\')\n        self.send_header(\'Expires\', \'0\')\n        super().end_headers()\n    def handle(self):\n        try:\n            super().handle()\n        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):\n            pass\nclass S(http.server.ThreadingHTTPServer):\n    allow_reuse_address = False\n    daemon_threads = True\n    def server_bind(self):\n        if hasattr(socket, \'SO_EXCLUSIVEADDRUSE\'):\n            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)\n        super().server_bind()\nsrv = None\nport = 4173\nfor p in range(4173, 4200):\n    probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)\n    probe.settimeout(0.15)\n    busy = (probe.connect_ex((\'127.0.0.1\', p)) == 0)\n    probe.close()\n    if busy:\n        continue\n    try:\n        srv = S((\'127.0.0.1\', p), functools.partial(H, directory=root))\n        port = p\n        break\n    except OSError:\n        continue\nif srv is None:\n    print(\'[ERROR] Ports 4173-4199 are all in use.\', flush=True)\n    sys.exit(2)\nurl = f\'http://127.0.0.1:{port}/\'\nlaunch_url = f\'{url}?v={int(time.time())}\'\nprint(f\'服务目录：{root}\', flush=True)\nprint(f\'启动地址：{url}\', flush=True)\nif has_portal:\n    print(f\'沙盘直达：{url}game/dist/index.html\', flush=True)\nprint(\'\', flush=True)\nprint(\'提示：关闭本窗口或按 Ctrl+C 即可停止本地服务。\', flush=True)\nprint(\'==========================================================\', flush=True)\nif open_browser:\n    def launch():\n        try:\n            os.startfile(launch_url)\n        except Exception:\n            webbrowser.open(launch_url)\n    threading.Timer(0.35, launch).start()\ntry:\n    srv.serve_forever()\nexcept KeyboardInterrupt:\n    pass\nfinally:\n    srv.server_close()')"
goto :after_server

:run_node
echo [OK] 使用 Node.js 启动本地离线 HTTP 服务...
node -e "const http=require('http'),fs=require('fs'),path=require('path'),cp=require('child_process');const root=path.resolve(process.env.EKON_SERVE_DIR);const hasPortal=process.env.EKON_HAS_PORTAL==='1';const openBrowser=process.env.EKON_NO_BROWSER!=='1';const M={'.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.mjs':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.glb':'model/gltf-binary','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg','.md':'text/markdown; charset=utf-8','.pdf':'application/pdf','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};const srv=http.createServer((req,res)=>{let u='/';try{u=decodeURIComponent((req.url||'/').split('?')[0]);}catch(e){res.writeHead(400);return res.end('Bad Request');}let fp=path.resolve(root,'.'+u);if(fp!==root&&!fp.startsWith(root+path.sep)){res.writeHead(403);return res.end('Forbidden');}if(fs.existsSync(fp)&&fs.statSync(fp).isDirectory())fp=path.join(fp,'index.html');if(!fs.existsSync(fp)||!fs.statSync(fp).isFile()){res.writeHead(404);return res.end('Not Found');}const ext=path.extname(fp).toLowerCase();res.writeHead(200,{'Content-Type':M[ext]||'application/octet-stream','Cache-Control':'no-store, no-cache, must-revalidate, max-age=0','Pragma':'no-cache','Expires':'0'});fs.createReadStream(fp).on('error',()=>res.end()).pipe(res);});let port=4173;srv.on('error',err=>{if((err.code==='EADDRINUSE'||err.code==='EACCES')&&port<4199){port++;srv.listen(port,'127.0.0.1');return;}console.error('[ERROR]',err.message);process.exit(2);});srv.on('listening',()=>{const url='http://127.0.0.1:'+port+'/';const launchUrl=url+'?v='+Date.now();console.log('服务目录：'+root);console.log('启动地址：'+url);if(hasPortal)console.log('沙盘直达：'+url+'game/dist/index.html');console.log('');console.log('提示：关闭本窗口或按 Ctrl+C 即可停止本地服务。');console.log('==========================================================');if(openBrowser){const c=cp.spawn('cmd',['/c','start','',launchUrl],{detached:true,stdio:'ignore',windowsHide:true});c.unref();}});srv.listen(port,'127.0.0.1');"
goto :after_server

:after_server
if errorlevel 1 (
  echo.
  echo [ERROR] 本地服务未能正常启动，请查看上方报错信息。
  pause
  exit /b 1
)
goto :eof

:missing_entry
echo [ERROR] 未找到预构建产物：%DIST_DIR%\index.html
echo         请确认已完整同步 game\dist\ 目录后再运行。
echo.
pause
exit /b 1
