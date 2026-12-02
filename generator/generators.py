import math
import random
import time
from math import comb
from typing import Any

import state


def _parse_coefficients(raw: Any, default: list[float]) -> list[float]:
    if raw is None:
        return default
    if isinstance(raw, str):
        return [float(x.strip()) for x in raw.split(",") if x.strip()]
    if isinstance(raw, (int, float)):
        return [float(raw)]
    return [float(c) for c in raw]


def _integrate(w_t: float, d: int, x_history: list[float]) -> float:
    """Reconstruct x_t from d-th order differenced value w_t using binomial expansion:
    x_t = w_t + sum_{k=1}^{d} C(d,k) * (-1)^{k+1} * x_{t-k}
    """
    result = w_t
    for k in range(1, d + 1):
        if len(x_history) >= k:
            result += comb(d, k) * ((-1) ** (k + 1)) * x_history[-k]
    return result


# ---------- Schema-based generation ----------

def generate_value(field_schema: dict[str, Any], context: dict[str, Any], t: int, all_field_schemas: dict[str, Any] | None = None) -> Any:
    field_type = field_schema.get("type")
    distribution = field_schema.get("distribution") or "uniform"
    noise = float(field_schema.get("noise", 0) or 0)

    if field_type in ("float", "double", "number", "int", "integer"):
        minimum = float(field_schema.get("min") if field_schema.get("min") is not None else 0)
        maximum = float(field_schema.get("max") if field_schema.get("max") is not None else minimum + 1)

        if distribution in ("uniform", "random"):
            value = random.uniform(minimum, maximum)

        elif distribution == "normal":
            mean = (minimum + maximum) / 2
            stddev = (maximum - minimum) / 6 if maximum != minimum else 1
            value = random.gauss(mean, stddev)

        elif distribution in ("sinus", "sinusoidal"):
            amplitude = (maximum - minimum) / 2
            midpoint = (maximum + minimum) / 2
            frequency = float(field_schema.get("frequency") or 1)
            value = midpoint + amplitude * math.sin(t / (frequency * 5))

        elif distribution == "correlated":
            other = field_schema.get("correlation_with")
            r_target = max(-1.0, min(1.0, float(field_schema.get("correlation", 0.5) or 0.5)))
            if other and other in context:
                avg_self = (minimum + maximum) / 2
                other_schema = (all_field_schemas or {}).get(other)
                if other_schema:
                    other_min = float(other_schema.get("min") if other_schema.get("min") is not None else 0)
                    other_max = float(other_schema.get("max") if other_schema.get("max") is not None else 1)
                    other_avg = (other_min + other_max) / 2
                    other_range = other_max - other_min if other_max != other_min else 1.0
                    other_dist = other_schema.get("distribution") or "uniform"
                    if other_dist in ("uniform", "random"):
                        std_other = other_range / (2.0 * math.sqrt(3.0))   # range / √12
                    elif other_dist in ("sinus", "sinusoidal"):
                        std_other = other_range / (2.0 * math.sqrt(2.0))   # amplitude / √2
                    else:
                        std_other = other_range / 6.0                       # normal / AR / ARMA (3σ rule)
                    std_self = (maximum - minimum) / 6.0
                    beta = r_target * std_self / std_other
                    # total noise variance needed for target r; subtract user noise variance (U(-n,n) → n²/3)
                    total_noise_var = (1.0 - r_target ** 2) * std_self ** 2
                    intrinsic_var   = max(0.0, total_noise_var - noise ** 2 / 3.0)
                    value = avg_self + beta * (context[other] - other_avg) + random.gauss(0, math.sqrt(intrinsic_var))
                else:
                    value = random.uniform(minimum, maximum)
            else:
                value = random.uniform(minimum, maximum)

        elif distribution == "discharge":
            start = float(field_schema.get("start") if field_schema.get("start") is not None else 100)
            discharge_per_tick = float(
                field_schema.get("discharge_per_tick") if field_schema.get("discharge_per_tick") is not None else 0.001
            )
            value = start - (t * discharge_per_tick)

        elif distribution == "ar":
            # Autoregressive model AR(p): x_t = sum(phi_i * x_{t-i}) + epsilon_t
            p = int(field_schema.get("ar_order", 1))
            phi = _parse_coefficients(field_schema.get("ar_coefficients"), [0.9])

            name = field_schema.get("name", "")
            history = state.field_history.get(name, [])
            sigma = noise if noise > 0 else (maximum - minimum) / 20

            value = (minimum + maximum) / 2 if len(history) < p else sum(
                phi[i] * history[-(i + 1)] for i in range(min(p, len(phi)))
            )
            value += random.gauss(0, sigma)
            value = max(min(value, maximum), minimum)

            state.field_history.setdefault(name, []).append(value)
            state.field_history[name] = state.field_history[name][-(p + 100):]

            if field_type in ("int", "integer"):
                return int(round(value))
            return round(value, 4)

        elif distribution == "arma":
            p = int(field_schema.get("ar_order", 1))
            q = int(field_schema.get("ma_order", 1))
            phi   = _parse_coefficients(field_schema.get("ar_coefficients"), [0.9])
            theta = _parse_coefficients(field_schema.get("ma_coefficients"), [0.3])

            name = field_schema.get("name", "")
            history = state.field_history.get(name, [])
            innovations = state.field_innovations.get(name, [])
            sigma = noise if noise > 0 else (maximum - minimum) / 20
            midpoint = (minimum + maximum) / 2

            epsilon = random.gauss(0, sigma)
            ar_part = (
                sum(phi[i] * history[-(i + 1)] for i in range(min(p, len(history), len(phi))))
                if history else midpoint
            )
            ma_part = sum(theta[j] * innovations[-(j + 1)] for j in range(min(q, len(innovations), len(theta))))

            value = (ar_part + ma_part + epsilon) if len(history) >= p else midpoint + epsilon
            value = max(min(value, maximum), minimum)

            state.field_history.setdefault(name, []).append(value)
            state.field_history[name] = state.field_history[name][-(p + 100):]
            state.field_innovations.setdefault(name, []).append(epsilon)
            state.field_innovations[name] = state.field_innovations[name][-(q + 100):]

            if field_type in ("int", "integer"):
                return int(round(value))
            return round(value, 4)

        elif distribution == "ma":
            # MA(q): x_t = μ + sum_{j=1}^{q} θ_j·ε_{t-j} + ε_t
            q = int(field_schema.get("ma_order", 1))
            theta = _parse_coefficients(field_schema.get("ma_coefficients"), [0.3])

            name = field_schema.get("name", "")
            innovations = state.field_innovations.get(name, [])
            sigma = noise if noise > 0 else (maximum - minimum) / 20
            midpoint = (minimum + maximum) / 2

            epsilon = random.gauss(0, sigma)
            ma_part = sum(theta[j] * innovations[-(j + 1)] for j in range(min(q, len(innovations), len(theta))))
            value = max(min(midpoint + ma_part + epsilon, maximum), minimum)

            state.field_innovations.setdefault(name, []).append(epsilon)
            state.field_innovations[name] = state.field_innovations[name][-(q + 100):]

            if field_type in ("int", "integer"):
                return int(round(value))
            return round(value, 4)

        elif distribution == "arima":
            # ARIMA(p,d,q) with logit/sigmoid transform to avoid hard clipping.
            # All AR+MA arithmetic happens in logit space (z), then sigmoid maps
            # z_t ∈ (-∞, +∞) back to (min, max) naturally without flat-lines.
            p = int(field_schema.get("ar_order", 1))
            d = max(0, int(field_schema.get("d_order", 1)))
            q = int(field_schema.get("ma_order", 0))
            phi   = _parse_coefficients(field_schema.get("ar_coefficients"), [0.9])
            theta = _parse_coefficients(field_schema.get("ma_coefficients"), [0.3])

            name = field_schema.get("name", "")
            diff_history = state.field_history.get(name, [])    # w_t in logit space
            innovations  = state.field_innovations.get(name, []) # ε_t in logit space
            z_history    = state.field_integrated.get(name, [])  # z_t in logit space

            data_range = maximum - minimum
            sigma_x = noise if noise > 0 else data_range / 20
            # Near midpoint (p=0.5) the logit derivative is 4, so scale sigma accordingly
            sigma_z = sigma_x / (data_range * 0.25)

            epsilon = random.gauss(0, sigma_z)

            if len(diff_history) < p:
                w_t = epsilon
            else:
                ar_part = sum(phi[i] * diff_history[-(i + 1)] for i in range(min(p, len(diff_history), len(phi))))
                ma_part = sum(theta[j] * innovations[-(j + 1)] for j in range(min(q, len(innovations), len(theta))))
                w_t = ar_part + ma_part + epsilon

            # Integrate in logit space — no clipping needed here
            # z_t = _integrate(w_t, d, z_history) if z_history else w_t

            # mean-reverting integration: kappa < 1.0 prevents unbounded drift
            kappa = float(field_schema.get("mean_reversion", 0.9995))
            if d > 0:
                z_prev = z_history[-1] if z_history else 0.0
                z_t = kappa * z_prev + w_t
            else:
                z_t = w_t

            # Sigmoid maps z_t ∈ (-∞, +∞) → (min, max)
            value = minimum + data_range / (1.0 + math.exp(-z_t))

            state.field_history.setdefault(name, []).append(w_t)
            state.field_history[name] = state.field_history[name][-(max(p, 1) + 100):]
            state.field_innovations.setdefault(name, []).append(epsilon)
            state.field_innovations[name] = state.field_innovations[name][-(max(q, 1) + 100):]
            state.field_integrated.setdefault(name, []).append(z_t)
            state.field_integrated[name] = state.field_integrated[name][-(d + 100):]

            if field_type in ("int", "integer"):
                return int(round(value))
            return round(value, 4)

        else:
            value = (minimum + maximum) / 2

        value += random.uniform(-noise, noise)
        value = max(min(value, maximum), minimum)
        if field_type in ("int", "integer"):
            return int(round(value))
        return round(value, 4)

    if field_type == "string":
        if field_schema.get("values"):
            return random.choice(field_schema["values"])
        if field_schema.get("constant") is not None:
            return field_schema["constant"]
        return str(field_schema.get("name", ""))

    if field_type == "boolean":
        probability = max(0.0, min(1.0, float(field_schema.get("probability", 0.5) or 0.5)))
        return random.random() < probability

    if field_type == "timestamp":
        return int(time.time() * 1e9)

    return None


def generate_object(schema: dict[str, Any], t: int) -> dict[str, Any]:
    all_field_schemas = {f["name"]: f for f in schema.get("fields", []) if f.get("name")}
    context: dict[str, Any] = {}
    for field in schema.get("fields", []):
        name = field.get("name")
        if not name:
            continue
        value = field.get("constant") if field.get("constant") is not None else generate_value(field, context, t, all_field_schemas)
        context[name] = value

    return context
