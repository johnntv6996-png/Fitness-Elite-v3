#!/usr/bin/env python3
"""dev-server.py — сервер разработки для Fitness Elite v3.

Только стандартная библиотека Python (никаких pip install). Запуск:

    python dev-server.py [порт]      # порт по умолчанию 8080

Что делает:
  1. Раздаёт файлы приложения из своей папки (index.html, src/, ...).
  2. GET /__dev/ping  → {"ok":true,"dev":true,"time":...} — по этому
     признаку приложение понимает, что оно в Dev (src/app/env.js).
  3. Следит за изменениями файлов (.js/.css/.html/.json/.webmanifest/.svg/.png)
     и рассылает SSE-события:
       - event: swap, data: {"module":"exercises","url":"/src/...?v=<mtime>"}
         — изменился файл МОДУЛЯ → браузер подменяет его на живой странице;
       - event: reload, data: {"path":...} — изменилось ядро/стили/индекс →
         проще всего перезагрузить страницу целиком (это редкость).
  4. Отдаёт все файлы с no-cache, чтобы Dev всегда видел свежий код.

Сопоставление «файл → модуль» (идентично main.js):
    src/modules/<name>-page.js → <route>
    src/modules/workout-flow.js → workoutFlow, workout-page.js → workout
"""

import json
import mimetypes
import os
import posixpath
import sys
import threading
import time
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080

# файлы, при изменении которых достаточно подменить модуль (не ядро)
MODULE_FILES = {
    'src/modules/welcome-page.js': 'welcome',
    'src/modules/plan-page.js': 'plan',
    'src/modules/exercises-page.js': 'exercises',
    'src/modules/stats-page.js': 'stats',
    'src/modules/survey-page.js': 'survey',
    'src/modules/achievements-page.js': 'achievements',
    'src/modules/measurements-page.js': 'measurements',
    'src/modules/nutrition-page.js': 'nutrition',
    'src/modules/anatomy-page.js': 'anatomy',
    'src/modules/styles-page.js': 'styles',
    'src/modules/settings-page.js': 'settings',
    'src/modules/workout-page.js': 'workout',
    'src/modules/workout-flow.js': 'workoutFlow',
}

WATCH_EXTS = {'.js', '.css', '.html', '.json', '.webmanifest', '.svg', '.png'}
DEBOUNCE_SEC = 0.25

# ---------------------------------------------------------------- SSE-шина

class SseBus:
    def __init__(self):
        self.clients = []          # list[handler]
        self.lock = threading.Lock()

    def subscribe(self, handler):
        with self.lock:
            self.clients.append(handler)
            print(f'[sse] +клиент (всего {len(self.clients)})', flush=True)

    def unsubscribe(self, handler):
        with self.lock:
            if handler in self.clients:
                self.clients.remove(handler)
            print(f'[sse] -клиент (всего {len(self.clients)})', flush=True)

    def send_event(self, event, data):
        payload = json.dumps(data, ensure_ascii=False)
        frame = f'event: {event}\ndata: {payload}\n\n'
        dead = []
        with self.lock:
            for client in list(self.clients):
                try:
                    client.wfile.write(frame.encode('utf-8'))
                    client.wfile.flush()
                except Exception:
                    dead.append(client)
            for client in dead:
                self.unsubscribe(client)


BUS = SseBus()

# ---------------------------------------------------------------- watcher

def log(msg):
    print(msg, flush=True)

def scan_tree():
    """Слепок состояния файлов: путь → mtime."""
    snap = {}
    for root, dirs, files in os.walk(BASE_DIR):
        dirs[:] = [d for d in dirs if d not in {'.git', 'node_modules', '__pycache__'}]
        for name in files:
            if os.path.splitext(name)[1].lower() in WATCH_EXTS:
                path = os.path.join(root, name)
                try:
                    snap[path] = os.path.getmtime(path)
                except OSError:
                    pass
    return snap


def watch_loop():
    snap = scan_tree()
    log(f'[watch] слежу за {len(snap)} файлами')
    pending = {}  # path → mtime появления события

    while True:
        time.sleep(0.4)
        fresh = scan_tree()
        # собрать изменения
        for path, mtime in fresh.items():
            if snap.get(path) != mtime:
                pending[path] = mtime
        if not pending:
            snap = fresh
            continue

        # debounce: подождать, пока изменения не успокоятся
        quiet = False
        while not quiet:
            time.sleep(DEBOUNCE_SEC)
            again = scan_tree()
            quiet = True
            for path, mtime in again.items():
                if snap.get(path) != mtime or path in pending:
                    if snap.get(path) != mtime:
                        pending[path] = mtime
                        quiet = False
            snap = again

        # разослать события
        for path in sorted(pending.keys()):
            rel = os.path.relpath(path, BASE_DIR).replace(os.sep, '/')
            module_id = MODULE_FILES.get(rel)
            if module_id:
                stamp = int(time.time() * 1000)
                log(f'[watch] swap: {rel} → модуль {module_id}')
                BUS.send_event('swap', {
                    'module': module_id,
                    'url': f'/{rel}?v={stamp}'
                })
            else:
                log(f'[watch] reload: {rel}')
                BUS.send_event('reload', {'path': rel})
        pending.clear()

# ---------------------------------------------------------------- HTTP

class DevHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def log_message(self, fmt, *args):
        # Тихий доступ к файлам; важное печатаем сами.
        if '/__dev/' not in (args[0] if args else ''):
            pass  # обычный GET — не spam'им консоль

    # ---------------- /__dev/* ----------------
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == '/__dev/ping':
            body = json.dumps({
                'ok': True, 'dev': True,
                'time': time.strftime('%Y-%m-%dT%H:%M:%S'),
                'server': 'dev-server.py'
            }).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if parsed.path == '/__dev/events':
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Connection', 'keep-alive')
            self.end_headers()
            BUS.subscribe(self)
            try:
                #心跳 каждые 15 c: держим соединение живым и ловим обрыв
                while True:
                    time.sleep(15)
                    self.wfile.write(b': ping\n\n')
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            finally:
                BUS.unsubscribe(self)
            return
        super().do_GET()

    def end_headers(self):
        # Dev всегда отдаёт свежие файлы.
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

    def guess_type(self, path):
        t = super().guess_type(path)
        if t in ('application/javascript', 'text/javascript'):
            return 'text/javascript; charset=utf-8'
        return t


def main():
    url = f'http://localhost:{PORT}/'
    print('=' * 52)
    print('  FITNESS ELITE — DEV SERVER (v3)')
    print(f'  Папка: {BASE_DIR}')
    print(f'  Адрес: {url}')
    print('  Dev-режим определяется приложением сам (GET /__dev/ping)')
    print('  Останов: Ctrl+C')
    print('=' * 52)

    threading.Thread(target=watch_loop, daemon=True).start()

    server = ThreadingHTTPServer(('127.0.0.1', PORT), DevHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\n[dev] остановлен')


if __name__ == '__main__':
    main()
