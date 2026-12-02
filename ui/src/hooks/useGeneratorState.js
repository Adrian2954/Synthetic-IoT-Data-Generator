import { useEffect, useState } from "react";
import { API_BASE, FIELD_UNITS, defaultConfig } from "../constants";

function parseArField(cfg) {
  const dist = cfg?.distribution;
  if (!["ar", "ma", "arma", "arima"].includes(dist)) return cfg;
  const result = { ...cfg };
  if (["ar", "arma", "arima"].includes(dist)) {
    const raw = cfg.ar_coefficients ?? "0.9";
    result.ar_coefficients = String(raw).split(",").map((s) => parseFloat(s.trim())).filter((n) => !isNaN(n));
  }
  if (["ma", "arma", "arima"].includes(dist)) {
    const maRaw = cfg.ma_coefficients ?? "0.3";
    result.ma_coefficients = String(maRaw).split(",").map((s) => parseFloat(s.trim())).filter((n) => !isNaN(n));
  }
  return result;
}

export function useGeneratorState() {
  const [config, setConfig] = useState(defaultConfig);
  const [selectedFields, setSelectedFields] = useState(
    new Set(["temperature", "humidity", "light", "power", "battery", "pressure"])
  );
  const [useMqtt, setUseMqtt] = useState(true);
  const [useHttp, setUseHttp] = useState(true);
  const [toasts, setToasts] = useState([]);
  const [isRunning, setIsRunning] = useState(false);
  const [generatedCount, setGeneratedCount] = useState(0);
  const [activeSchema, setActiveSchema] = useState(null);
  const [schemaEditJson, setSchemaEditJson] = useState("");
  const [schemaEditError, setSchemaEditError] = useState("");
  const [schemaFile, setSchemaFile] = useState(null);
  const [previewData, setPreviewData] = useState(null);

  const setStatus = (message) => {
    const isError = /fail|error|invalid|select at least|not running/i.test(message);
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type: isError ? "error" : "success" }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3000);
  };

  useEffect(() => {
    const poll = async () => {
      try {
        const res = await fetch(`${API_BASE}/status`);
        if (res.ok) {
          const data = await res.json();
          setIsRunning(data.running);
          setGeneratedCount(data.count ?? 0);
        }
      } catch {}
    };
    poll();
    const id = setInterval(poll, 3000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const boot = async () => {
      try {
        const [cfgRes, commRes, schemaRes] = await Promise.all([
          fetch(`${API_BASE}/config`),
          fetch(`${API_BASE}/get_communication`),
          fetch(`${API_BASE}/schema`),
        ]);
        if (cfgRes.ok) { const cfg = await cfgRes.json(); setConfig((prev) => ({ ...prev, ...cfg })); }
        if (commRes.ok) {
          const comm = await commRes.json();
          setUseMqtt(comm.modes?.includes("mqtt"));
          setUseHttp(comm.modes?.includes("http"));
        }
        if (schemaRes.ok) {
          const schemaData = await schemaRes.json();
          if (schemaData.schema) {
            setActiveSchema(schemaData.schema);
            setSchemaEditJson(JSON.stringify(schemaData.schema, null, 2));
          }
        }
      } catch (err) {
        setStatus(`Boot error: ${err.message}`);
      }
    };
    boot();
  }, []);

  const updateFieldCfg = (fieldName, patch) =>
    setConfig((prev) => ({ ...prev, [fieldName]: { ...prev[fieldName], ...patch } }));

  const applyCommunication = async () => {
    const modes = [];
    if (useMqtt) modes.push("mqtt");
    if (useHttp) modes.push("http");
    if (!modes.length) { setStatus("Select at least one communication mode."); return; }
    const res = await fetch(`${API_BASE}/set_communication`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modes }),
    });
    if (!res.ok) { setStatus("Failed to update communication."); return; }
    if (useHttp) {
      await fetch(`${API_BASE}/set_http_endpoint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ http_endpoint: config.http_endpoint || "" }),
      });
    }
    setStatus("Communication settings updated.");
  };

  const startGenerator = async () => {
    if (!activeSchema) { setStatus("No schema active. Go to Config and click Apply Config first."); return; }
    try {
      const res = await fetch(`${API_BASE}/start`, { method: "POST" });
      setStatus(`Generator: ${(await res.json()).status}`);
    } catch (e) { setStatus(`Start failed: ${e.message}`); }
  };

  const stopGenerator = async () => {
    try {
      const res = await fetch(`${API_BASE}/stop`, { method: "POST" });
      setStatus(`Generator: ${(await res.json()).status}`);
    } catch (e) { setStatus(`Stop failed: ${e.message}`); }
  };

  const refreshSchema = async () => {
    const res = await fetch(`${API_BASE}/schema`);
    if (!res.ok) { setStatus("Failed to load active schema."); return; }
    const data = await res.json();
    setActiveSchema(data.schema || null);
    setSchemaEditJson(data.schema ? JSON.stringify(data.schema, null, 2) : "");
  };

  const applyConfig = async () => {
    const FIELD_TYPES = { temperature: "float", humidity: "float", light: "int", power: "float", pressure: "float", heart_rate: "int", noise_db: "float" };
    const FIELD_ORDER = ["temperature", "humidity", "light", "power", "battery", "pressure", "heart_rate", "noise_db"];
    const schema = {
      measurement: "sensor_data",
      frequency: config.frequency || 1,
      packet_loss: (config.packet_loss_pct ?? 0) / 100,
      device_tag: { name: "device", value: "sensor_1" },
      fields: [],
    };
    for (const name of FIELD_ORDER) {
      if (!selectedFields.has(name)) continue;
      if (name === "battery") {
        const battDist = config.battery?.distribution ?? "discharge";
        if (battDist === "arima") {
          schema.fields.push({ name: "battery", type: "float", unit: FIELD_UNITS.battery, min: config.battery?.min ?? 0, max: config.battery?.max ?? 100, ...parseArField(config.battery) });
        } else {
          schema.fields.push({ name: "battery", type: "float", unit: FIELD_UNITS.battery, distribution: "discharge", ...config.battery, min: 0, max: 100 });
        }
      } else {
        schema.fields.push({ name, type: FIELD_TYPES[name], unit: FIELD_UNITS[name], ...parseArField(config[name]) });
      }
    }
    const res = await fetch(`${API_BASE}/set_schema`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ schema }),
    });
    if (!res.ok) { setStatus("Failed to apply schema."); return; }
    await refreshSchema();
    setStatus("Config applied.");
  };

  const unsetSchema = async () => {
    const res = await fetch(`${API_BASE}/unset_schema`, { method: "POST" });
    if (!res.ok) { setStatus("Failed to clear schema."); return; }
    setActiveSchema(null);
    setSchemaEditJson("");
    setPreviewData(null);
    setStatus("Schema cleared.");
  };

  const uploadSchema = async () => {
    if (!schemaFile) { setStatus("No file selected."); return; }
    const formData = new FormData();
    formData.append("file", schemaFile);
    const res = await fetch(`${API_BASE}/set_schema`, { method: "POST", body: formData });
    if (!res.ok) { setStatus("Schema upload failed."); return; }
    await refreshSchema();
    setStatus("Schema uploaded.");
  };

  const saveSchemaEdit = async () => {
    setSchemaEditError("");
    let parsed;
    try { parsed = JSON.parse(schemaEditJson); }
    catch (e) { setSchemaEditError(`Invalid JSON: ${e.message}`); return; }
    const res = await fetch(`${API_BASE}/update_schema`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ schema: parsed }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setSchemaEditError(err.message || "Update failed");
      return;
    }
    const data = await res.json();
    setActiveSchema(data.schema);
    setSchemaEditJson(JSON.stringify(data.schema, null, 2));
    setConfig((prev) => ({
      ...prev,
      ...(data.schema.frequency != null ? { frequency: data.schema.frequency } : {}),
      ...(data.schema.packet_loss_probability != null ? { packet_loss_pct: data.schema.packet_loss_probability * 100 } : {}),
    }));
    setStatus("Schema updated.");
  };

  const generateOnce = async () => {
    try {
      const res = await fetch(`${API_BASE}/generate_once`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setStatus(`Preview failed: ${err.error || "no schema loaded"}`);
        return;
      }
      setPreviewData((await res.json()).object);
      setStatus("Preview generated.");
    } catch (e) { setStatus(`Preview failed: ${e.message}`); }
  };

  const exportFile = async (format) => {
    try {
      if (format === "csv") {
        const res = await fetch(`${API_BASE}/export_csv`);
        if (!res.ok) { setStatus("No data to export."); return; }
        const url = URL.createObjectURL(await res.blob());
        Object.assign(document.createElement("a"), { href: url, download: "generated_data.csv" }).click();
        URL.revokeObjectURL(url);
      } else if (format === "json") {
        const res = await fetch(`${API_BASE}/export_json`);
        if (!res.ok) { setStatus("No data to export."); return; }
        const url = URL.createObjectURL(new Blob([JSON.stringify(await res.json(), null, 2)], { type: "application/json" }));
        Object.assign(document.createElement("a"), { href: url, download: "generated_data.json" }).click();
        URL.revokeObjectURL(url);
      }
    } catch (e) { setStatus(`Export failed: ${e.message}`); }
  };

  return {
    config, setConfig, updateFieldCfg,
    selectedFields, setSelectedFields,
    useMqtt, setUseMqtt,
    useHttp, setUseHttp,
    toasts,
    isRunning, generatedCount,
    activeSchema,
    schemaEditJson, setSchemaEditJson,
    schemaEditError, setSchemaEditError,
    schemaFile, setSchemaFile,
    previewData,
    applyCommunication,
    startGenerator, stopGenerator,
    applyConfig,
    refreshSchema, unsetSchema, uploadSchema, saveSchemaEdit,
    generateOnce,
    exportFile,
  };
}
