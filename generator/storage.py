import time
from typing import Any

import paho.mqtt.client as mqtt
import psycopg2
import requests
from influxdb_client import InfluxDBClient, Point, WritePrecision
from influxdb_client.client.write_api import SYNCHRONOUS
from psycopg2.extras import Json

import state
from config import (
    INFLUX_BUCKET, INFLUX_ORG, INFLUX_TOKEN, INFLUX_URL,
    MQTT_BROKER, MQTT_PORT,
    POSTGRES_DB, POSTGRES_HOST, POSTGRES_PASSWORD, POSTGRES_PORT, POSTGRES_USER,
)

_influx_client = InfluxDBClient(url=INFLUX_URL, token=INFLUX_TOKEN, org=INFLUX_ORG)
_write_api = _influx_client.write_api(write_options=SYNCHRONOUS)


def init_mqtt() -> None:
    if state.mqtt_client is not None:
        try:
            state.mqtt_client.loop_stop()
            state.mqtt_client.disconnect()
        except Exception:
            pass
    state.mqtt_client = mqtt.Client()
    try:
        state.mqtt_client.connect(MQTT_BROKER, MQTT_PORT, keepalive=60)
        state.mqtt_client.loop_start()
        print(f"Connected to MQTT broker: {MQTT_BROKER}:{MQTT_PORT}")
    except Exception as exc:
        print(f"Failed to connect to MQTT: {exc}")


def init_postgres() -> None:
    if state.pg_conn is not None:
        try:
            state.pg_conn.close()
        except Exception:
            pass
        state.pg_conn = None
    for attempt in range(5):
        try:
            state.pg_conn = psycopg2.connect(
                host=POSTGRES_HOST, port=POSTGRES_PORT,
                database=POSTGRES_DB, user=POSTGRES_USER, password=POSTGRES_PASSWORD,
            )
            print(f"Connected to PostgreSQL: {POSTGRES_HOST}:{POSTGRES_PORT}/{POSTGRES_DB}")
            return
        except Exception as exc:
            if attempt < 4:
                print(f"PostgreSQL retry {attempt + 1}/5: {exc}")
                time.sleep(2)
            else:
                print(f"Failed to connect PostgreSQL after 5 attempts: {exc}")


def write_to_influx(point: Point) -> None:
    try:
        _write_api.write(bucket=INFLUX_BUCKET, org=INFLUX_ORG, record=point)
    except Exception as exc:
        print(f"Influx write error: {exc}")


def save_to_postgres(measurement: str, device: str, data: dict[str, Any]) -> None:
    if state.pg_conn is None:
        return
    try:
        cursor = state.pg_conn.cursor()
        cursor.execute(
            "INSERT INTO sensor_data (measurement, device, data) VALUES (%s, %s, %s)",
            (measurement, device, Json(data)),
        )
        state.pg_conn.commit()
        cursor.close()
    except Exception as exc:
        print(f"PostgreSQL write error: {exc}")
        try:
            state.pg_conn.rollback()
        except Exception:
            pass
        try:
            state.pg_conn.close()
        except Exception:
            pass
        init_postgres()


def send_http(endpoint: str, payload: dict[str, Any]) -> None:
    try:
        requests.post(endpoint, json=payload, timeout=10)
    except Exception as exc:
        print(f"HTTP send failed: {exc}")


def object_to_point(obj: dict[str, Any], schema: dict[str, Any]) -> Point:
    measurement = schema.get("measurement", "measurement")
    point = Point(measurement)
    if schema.get("device_tag"):
        point = point.tag(schema["device_tag"]["name"], schema["device_tag"]["value"])
    for field in schema.get("fields", []):
        name = field.get("name")
        if not name or name not in obj or obj[name] is None:
            continue
        if field.get("is_tag"):
            point = point.tag(name, str(obj[name]))
        else:
            point = point.field(name, obj[name])
    return point.time(int(time.time() * 1e9), WritePrecision.NS)


def publish_mqtt(data: dict[str, Any]) -> None:
    if state.mqtt_client is None:
        return
    try:
        for field_name, field_value in data.items():
            state.mqtt_client.publish(f"sensor/{field_name}", str(field_value))
    except Exception as exc:
        print(f"MQTT publish failed: {exc}")
