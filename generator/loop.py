import random
import time
from concurrent.futures import ThreadPoolExecutor

import state
from config import load_config
from generators import generate_object
from storage import object_to_point, publish_mqtt, save_to_postgres, send_http, write_to_influx


def data_loop() -> None:
    config = load_config()
    t = 0
    print("IoT Data Generator started.")

    while state.is_generating:
        sleep_s = _get_sleep(config, t)
        try:
            if state.current_schema is not None:
                _run_schema_tick(t)
        except Exception as exc:
            print(f"[t={t}] Tick error: {exc}")

        time.sleep(sleep_s)
        t += 1

    print("Data generation stopped.")


def _get_sleep(config: dict, t: int) -> float:
    return max(float((state.current_schema or {}).get("frequency") or config.get("frequency", 1)), 0.025)


def _run_schema_tick(t: int) -> None:
    loss_prob = float(state.current_schema.get("packet_loss") or 0)
    if loss_prob > 0 and random.random() < loss_prob:
        print(f"[t={t}] Packet lost (probability={loss_prob:.1%})")
        return

    generated = generate_object(state.current_schema, t)
    point = object_to_point(generated, state.current_schema)

    measurement = state.current_schema.get("measurement", "measurement")
    device_tag = state.current_schema.get("device_tag")
    device = device_tag.get("value") if isinstance(device_tag, dict) else "unknown"

    with ThreadPoolExecutor(max_workers=2) as executor:
        executor.submit(write_to_influx, point)
        executor.submit(save_to_postgres, measurement, device, generated)

    state.generated_data.append(generated)
    if len(state.generated_data) > state.MAX_GENERATED_DATA:
        del state.generated_data[0]
    state.generated_count += 1

    if "http" in state.communication_modes and state.http_endpoint:
        send_http(state.http_endpoint, generated)

    if "mqtt" in state.communication_modes:
        publish_mqtt(generated)
