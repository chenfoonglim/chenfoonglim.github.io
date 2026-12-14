"""Shows the site on this computer while you work on it.

    python3 scripts/preview.py          then open http://localhost:5502
    python3 scripts/preview.py 5600     to use another port

Python's own "python3 -m http.server" also works, but it has two problems
with this site: it drops files when a browser asks for many at once (the
background then doesn't load), and browsers keep old copies of the scripts.
This one does neither. Uses only the standard library.
"""

import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SITE_FOLDER = Path(__file__).resolve().parent.parent
DEFAULT_PORT = 5502


class PreviewServer(ThreadingHTTPServer):
    request_queue_size = 128      # files that can wait their turn (Python's default is 5)


class PreviewHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")      # always fetch the newest files
        super().end_headers()

    def log_request(self, code="-", size="-"):
        pass                      # only errors are worth showing


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PORT
    with PreviewServer(("", port), partial(PreviewHandler, directory=str(SITE_FOLDER))) as server:
        print(f"Preview: http://localhost:{port} (Ctrl+C to stop)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
