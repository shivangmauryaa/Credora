"""Authenticated adapters for the investigation tools included with Credora MVP."""
import json
import os
import shutil
import subprocess
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool

import wafer
from backend import store

tools = APIRouter(prefix="/api")
ROOT = Path(__file__).resolve().parent
WORKER = ROOT / "mvp_worker"
FEATURES = ("screen", "product", "translate", "alert", "ocr")
SETTINGS = {
    "product": ("CREDORA_FEED_URL", "CREDORA_FEED_TOKEN"),
    "alert": ("CREDORA_WEBHOOK_URL", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID",
              "RESEND_API_KEY", "CREDORA_EMAIL_FROM", "CREDORA_EMAIL_TO"),
    "ocr": ("TESSERACT_PATH", "CREDORA_OCR_LANG"),
}


def failure(message, status):
    return JSONResponse({"error": message}, status_code=status)


def execute(cmd, data, env=None):
    return subprocess.run(cmd, cwd=ROOT, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          timeout=40, env=env, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def windows_ocr(data=None):
    result = execute(["powershell.exe", "-NoProfile", "-NonInteractive", "-File",
                      str(WORKER / "recognize.ps1"), "probe" if data is None else "read"], data or b"")
    return result.stdout.decode("utf8").strip() if result.returncode == 0 else ""


@lru_cache(maxsize=1)
def native_ocr():
    if os.name != "nt" or shutil.which(os.getenv("TESSERACT_PATH") or "tesseract"):
        return False
    try:
        return windows_ocr() == "ready"
    except (OSError, subprocess.SubprocessError):
        return False


def feature(name, mime, data):
    try:
        if name == "ocr" and native_ocr():
            if not ((mime == "image/png" and data.startswith(b"\x89PNG\r\n\x1a\n")) or
                    (mime == "image/jpeg" and data.startswith(b"\xff\xd8"))):
                return failure("Choose a PNG or JPEG image.", 415)
            text = windows_ocr(data)
            return {"text": text} if text else failure("No text recognized. Try a clearer image up to 4096 pixels across.", 422)
        node = shutil.which("node")
        if not node:
            return failure("Install Node.js 22 or later for this integration.", 503)
        # Supply only the configuration for the requested operation.
        keys = ("PATH", "SystemRoot", "TEMP", "TMP", "USERPROFILE", "LOCALAPPDATA", "ProgramFiles")
        env = {k: os.environ[k] for k in keys if k in os.environ}
        if name == "capabilities":
            for group in SETTINGS.values():
                env.update({k: "configured" for k in group if os.getenv(k) and k != "TESSERACT_PATH"})
            if os.getenv("TESSERACT_PATH"):
                env["TESSERACT_PATH"] = os.environ["TESSERACT_PATH"]
            if wafer.key():
                env["WAFER_API_KEY"] = "configured"
        else:
            env.update({k: os.environ[k] for k in SETTINGS.get(name, ()) if os.getenv(k)})
            if name == "translate":
                env["WAFER_API_KEY"] = wafer.key() or ""
        result = execute([node, str(WORKER / "run.mjs"), name, mime], data, env)
        status, payload = result.stdout.split(b"\n", 1)
        if name == "capabilities":
            config = json.loads(payload)
            if native_ocr():
                config.update(ocr=True, ocrEngine="Windows OCR")
            elif config.get("ocr"):
                config["ocrEngine"] = "Tesseract"
            return config
        return Response(payload, status_code=int(status), media_type="application/json")
    except subprocess.TimeoutExpired:
        return failure("Processing timed out. Please try again.", 504)
    except (ValueError, OSError, subprocess.SubprocessError):
        return failure("The local integration could not run. Check its configuration.", 503)


@tools.get("/capabilities")
def capabilities(request: Request):
    with store(request):
        pass
    return feature("capabilities", "application/json", b"")


async def invoke(request: Request):
    name = request.url.path.rsplit("/", 1)[-1]
    with store(request, permission="edit" if name == "alert" else "read"):
        pass
    if request.headers.get("x-credora-chat") != "1":
        return failure("Use the Credora request header.", 403)
    mime = request.headers.get("content-type", "").split(";")[0].lower().strip()
    if mime not in (("image/png", "image/jpeg") if name == "ocr" else ("application/json",)):
        return failure("Check the request content type.", 415)
    limit = (5 if name == "ocr" else 4) * 1024 * 1024
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > limit:
            return failure("Request exceeds the size limit.", 413)
        data.extend(chunk)
    return await run_in_threadpool(feature, name, mime, bytes(data))


for endpoint in FEATURES:
    tools.add_api_route("/" + endpoint, invoke, methods=["POST"], name=endpoint, operation_id="desk_" + endpoint)
