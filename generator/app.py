import csv
import io
import json
import logging
import os
import threading
import time
import xml.etree.ElementTree as ET
from typing import Any

logging.getLogger("uvicorn.access").addFilter(
    type("_StatusFilter", (logging.Filter,), {"filter": lambda self, r: "/status" not in r.getMessage()})()
)

from fastapi import FastAPI, File, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

import state
from config import load_config
from generators import generate_object
from loop import data_loop
from dashboard import delete_schema_dashboard, push_schema_dashboard
from schema import parse_json_schema, parse_xml_schema, save_schema_to_file
from storage import init_mqtt, init_postgres

def _clear_field_state() -> None:
    state.field_history.clear()
    state.field_innovations.clear()
    state.field_integrated.clear()


app = FastAPI(title="IoT Generator API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/status")
def status() -> dict[str, Any]:
    return {"running": state.is_generating, "count": state.generated_count}


@app.post("/start")
def start_generation() -> dict[str, str]:
    with state.start_lock:
        if state.is_generating:
            return {"status": "already running"}
        state.generated_data.clear()
        state.generated_count = 0
        state.http_endpoint = load_config().get("http_endpoint", "")
        init_mqtt()
        init_postgres()
        state.is_generating = True
        state.generator_thread = threading.Thread(target=data_loop, daemon=True)
        state.generator_thread.start()
    return {"status": "started"}


@app.post("/stop")
def stop_generation() -> dict[str, str]:
    if not state.is_generating:
        return {"status": "not running"}
    state.is_generating = False
    return {"status": "stopping"}


@app.get("/export_json")
def export_json() -> JSONResponse:
    if not state.generated_data:
        return JSONResponse({"error": "no data to export"}, status_code=400)
    return JSONResponse(state.generated_data)


@app.get("/export_csv")
def export_csv() -> StreamingResponse:
    if not state.generated_data:
        return JSONResponse({"error": "no data to export"}, status_code=400)
    seen: dict[str, None] = {}
    for record in state.generated_data:
        seen.update(dict.fromkeys(record))
    fieldnames = list(seen)
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(state.generated_data)
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=generated_data.csv"},
    )


@app.get("/config")
def get_config() -> dict[str, Any]:
    return load_config()


@app.get("/get_communication")
def get_communication() -> dict[str, list[str]]:
    return {"modes": state.communication_modes}


@app.post("/set_communication")
async def set_communication(request: Request) -> JSONResponse:
    body = await request.json()
    modes = body.get("modes")
    if not isinstance(modes, list):
        return JSONResponse({"status": "error", "message": "provide modes list"}, status_code=400)
    allowed = {"mqtt", "http"}
    invalid = [m for m in modes if m not in allowed]
    if invalid:
        return JSONResponse({"status": "error", "message": f"unknown modes: {invalid}"}, status_code=400)
    state.communication_modes = modes
    return JSONResponse({"status": "ok", "modes": state.communication_modes}, status_code=200)


@app.post("/set_http_endpoint")
async def set_http_endpoint(request: Request) -> JSONResponse:
    body = await request.json()
    endpoint = body.get("http_endpoint")
    if endpoint is None:
        return JSONResponse({"status": "error", "message": "provide http_endpoint"}, status_code=400)
    try:
        cfg = load_config()
        cfg["http_endpoint"] = endpoint
        with open("config.json", "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=4)
    except Exception as exc:
        return JSONResponse({"status": "error", "message": str(exc)}, status_code=500)
    state.http_endpoint = endpoint
    return JSONResponse({"status": "ok", "http_endpoint": endpoint}, status_code=200)


@app.post("/set_schema")
async def set_schema(request: Request, file: UploadFile | None = File(default=None)) -> JSONResponse:
    if file is not None:
        filename = file.filename or "uploaded"
        data = await file.read()
        try:
            if filename.lower().endswith(".json"):
                raw = json.loads(data.decode("utf-8"))
                state.current_schema = parse_json_schema(raw)
            elif filename.lower().endswith(".xml"):
                root = ET.fromstring(data)
                state.current_schema = parse_xml_schema(root)
            else:
                return JSONResponse({"status": "error", "message": "unsupported file type"}, status_code=400)
            _clear_field_state()
            save_schema_to_file(state.current_schema)
            push_schema_dashboard(state.current_schema)
            return JSONResponse({"status": "ok", "message": "schema set from file"}, status_code=200)
        except Exception as exc:
            return JSONResponse({"status": "error", "message": str(exc)}, status_code=400)

    try:
        body = await request.json()
    except Exception as exc:
        return JSONResponse({"status": "error", "message": f"invalid json: {exc}"}, status_code=400)
    if not body:
        return JSONResponse({"status": "error", "message": "no body or file provided"}, status_code=400)
    try:
        raw_schema = body.get("schema") if isinstance(body, dict) and body.get("schema") else body
        state.current_schema = parse_json_schema(raw_schema)
        _clear_field_state()
        save_schema_to_file(state.current_schema)
        push_schema_dashboard(state.current_schema)
        return JSONResponse({"status": "ok", "message": "schema set from body"}, status_code=200)
    except Exception as exc:
        return JSONResponse({"status": "error", "message": str(exc)}, status_code=400)


@app.get("/schema")
def get_schema() -> dict[str, Any]:
    if state.current_schema is not None:
        return {"schema": state.current_schema}
    if os.path.exists(state.SCHEMA_SAVE_PATH):
        with open(state.SCHEMA_SAVE_PATH, encoding="utf-8") as f:
            return {"schema": json.load(f)}
    return {"schema": None}


@app.post("/unset_schema")
def unset_schema() -> dict[str, str]:
    state.current_schema = None
    _clear_field_state()
    if os.path.exists(state.SCHEMA_SAVE_PATH):
        os.remove(state.SCHEMA_SAVE_PATH)
    delete_schema_dashboard()
    return {"status": "ok", "message": "schema cleared"}


@app.post("/update_schema")
async def update_schema(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception as exc:
        return JSONResponse({"status": "error", "message": f"invalid json: {exc}"}, status_code=400)
    if not body:
        return JSONResponse({"status": "error", "message": "empty body"}, status_code=400)

    if body.get("schema"):
        try:
            state.current_schema = parse_json_schema(body["schema"])
            save_schema_to_file(state.current_schema)
            push_schema_dashboard(state.current_schema)
            return JSONResponse({"status": "ok", "schema": state.current_schema}, status_code=200)
        except Exception as exc:
            return JSONResponse({"status": "error", "message": str(exc)}, status_code=400)

    field_name = body.get("field")
    changes = body.get("changes")
    if not field_name or not isinstance(changes, dict):
        return JSONResponse({"status": "error", "message": "provide field and changes dict"}, status_code=400)
    if state.current_schema is None:
        return JSONResponse({"status": "error", "message": "no schema loaded"}, status_code=400)

    found = False
    for field in state.current_schema.get("fields", []):
        if field.get("name") != field_name:
            continue
        for key, value in changes.items():
            if key in ("min", "max", "noise", "correlation", "frequency", "start", "discharge_per_tick"):
                try:
                    value = float(value)
                except Exception:
                    pass
            field[key] = value
        found = True
        break

    if not found:
        return JSONResponse({"status": "error", "message": f"field '{field_name}' not found"}, status_code=404)
    save_schema_to_file(state.current_schema)
    return JSONResponse({"status": "ok", "schema": state.current_schema}, status_code=200)


@app.get("/generate_once")
def generate_once() -> JSONResponse:
    if state.current_schema is None:
        return JSONResponse({"error": "no schema loaded"}, status_code=400)
    generated = generate_object(state.current_schema, int(time.time()))
    return JSONResponse({"object": generated}, status_code=200)
