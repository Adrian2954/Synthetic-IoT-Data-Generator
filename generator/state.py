import threading
from typing import Any

import paho.mqtt.client as mqtt
import psycopg2

is_generating: bool = False
generator_thread: threading.Thread | None = None
start_lock: threading.Lock = threading.Lock()
mqtt_client: mqtt.Client | None = None
pg_conn: psycopg2.extensions.connection | None = None
current_schema: dict[str, Any] | None = None
communication_modes: list[str] = []
http_endpoint: str = ""
field_history: dict[str, list[float]] = {}
field_innovations: dict[str, list[float]] = {}
field_integrated: dict[str, list[float]] = {}
generated_data: list[dict] = []
generated_count: int = 0

SCHEMA_SAVE_PATH = "schema.json"
MAX_GENERATED_DATA = 500_000
