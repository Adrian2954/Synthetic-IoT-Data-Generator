import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { useGeneratorState } from "./hooks/useGeneratorState";
import { ToastContainer } from "./components/Toast";
import ConfigPage from "./pages/ConfigPage";
import SchemaPage from "./pages/SchemaPage";
import VisualizationPage from "./pages/VisualizationPage";

const NAV_ITEMS = [
  { key: "config",        label: "Config",        icon: "tune" },
  { key: "schema",        label: "Schema Upload",  icon: "upload_file" },
  { key: "visualization", label: "Visualization",  icon: "monitoring" },
];

export default function App() {
  const [page, setPage] = useState("config");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [grafanaDashboard, setGrafanaDashboard] = useState("schema");

  const state = useGeneratorState();
  const {
    config, setConfig, updateFieldCfg,
    selectedFields, setSelectedFields,
    useMqtt, setUseMqtt, useHttp, setUseHttp,
    toasts, isRunning, generatedCount, activeSchema,
    schemaEditJson, setSchemaEditJson,
    schemaEditError, setSchemaEditError,
    schemaFile, setSchemaFile,
    previewData,
    applyCommunication, startGenerator, stopGenerator,
    applyConfig, refreshSchema, unsetSchema,
    uploadSchema, saveSchemaEdit, generateOnce, exportFile,
  } = state;

  return (
    <div className="min-h-screen bg-background text-on-surface font-body-md">

      <aside className={`h-screen fixed left-0 top-0 border-r border-outline-variant bg-surface flex flex-col transition-all duration-200 overflow-hidden ${sidebarCollapsed ? "w-0 p-0 border-r-0" : "w-64 p-md"}`}>
        <div className="mb-xl px-sm">
          <h1 className="font-display text-h3 font-bold text-primary">GenCore IoT</h1>
        </div>
        <nav className="flex-1 flex flex-col gap-xs">
          {NAV_ITEMS.map(({ key, label, icon }) => (
            <button
              key={key}
              onClick={() => setPage(key)}
              className={`flex items-center gap-md p-md rounded-lg font-bold transition-all duration-150 ease-in-out active:scale-95 ${
                page === key
                  ? "bg-secondary-container text-on-secondary-container"
                  : "text-on-surface-variant hover:bg-surface-container-high"
              }`}
            >
              <span className="material-symbols-outlined">{icon}</span>
              <span className="font-label-md">{label}</span>
            </button>
          ))}
        </nav>
      </aside>

      <header className={`fixed top-0 right-0 h-16 border-b border-outline-variant bg-surface flex justify-between items-center px-lg z-10 transition-all duration-200 ${sidebarCollapsed ? "w-full" : "w-[calc(100%-16rem)] ml-64"}`}>
        <div className="flex items-center gap-md">
          <button
            className="flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-container-high transition-colors"
            onClick={() => setSidebarCollapsed((p) => !p)}
            title={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
          >
            <span className="material-symbols-outlined text-[22px]">{sidebarCollapsed ? "menu" : "menu_open"}</span>
          </button>
          <h2 className="font-display text-h2 font-semibold text-on-surface">
            {page === "config" ? "Config" : page === "schema" ? "Schema Upload" : "Visualization"}
          </h2>
        </div>
        <div className="flex items-center gap-md">
          <div className="flex items-center gap-xs">
            <div className={`w-2 h-2 rounded-full ${isRunning ? "bg-green-400 animate-pulse" : "bg-on-surface-variant/40"}`} />
            <span className="text-[16px] text-on-surface-variant">{isRunning ? "Running" : "Stopped"}</span>
            <span className="text-[16px] text-on-surface-variant">· {generatedCount} records</span>
          </div>
          <button disabled={isRunning || !activeSchema} onClick={startGenerator}
            className="flex items-center gap-xs px-3 py-1.5 rounded-lg text-[16px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed bg-secondary-container text-on-secondary-container hover:brightness-110"
          >
            <span className="material-symbols-outlined text-[15px]">play_arrow</span>
            Start
          </button>
          <button disabled={!isRunning} onClick={stopGenerator}
            className="flex items-center gap-xs px-3 py-1.5 rounded-lg text-[16px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed bg-error-container text-on-error-container hover:brightness-110"
          >
            <span className="material-symbols-outlined text-[15px]">stop</span>
            Stop
          </button>
          {generatedCount > 0 && (
            <div className="flex items-center gap-xs">
              <button onClick={() => exportFile("csv")}
                className="flex items-center gap-xs px-3 py-1.5 rounded-lg border border-outline-variant bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors text-[16px]"
              >
                <span className="material-symbols-outlined text-[15px]">download</span>
                CSV
              </button>
              <button onClick={() => exportFile("json")}
                className="flex items-center gap-xs px-3 py-1.5 rounded-lg border border-outline-variant bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors text-[16px]"
              >
                <span className="material-symbols-outlined text-[15px]">data_object</span>
                JSON
              </button>
            </div>
          )}
        </div>
      </header>

      <main className={`pt-[88px] min-h-screen p-lg bg-background transition-all duration-200 ${sidebarCollapsed ? "ml-0" : "ml-64"}`}>
        <div className="max-w-7xl mx-auto space-y-3xl">
          {page === "config" && (
            <ConfigPage
              config={config} setConfig={setConfig} updateFieldCfg={updateFieldCfg}
              selectedFields={selectedFields} setSelectedFields={setSelectedFields}
              useMqtt={useMqtt} setUseMqtt={setUseMqtt}
              useHttp={useHttp} setUseHttp={setUseHttp}
              applyCommunication={applyCommunication}
              applyConfig={applyConfig}
            />
          )}
          {page === "schema" && (
            <SchemaPage
              config={config} setConfig={setConfig}
              useMqtt={useMqtt} setUseMqtt={setUseMqtt}
              useHttp={useHttp} setUseHttp={setUseHttp}
              applyCommunication={applyCommunication}
              activeSchema={activeSchema} refreshSchema={refreshSchema} unsetSchema={unsetSchema}
              schemaEditJson={schemaEditJson} setSchemaEditJson={setSchemaEditJson}
              schemaEditError={schemaEditError} setSchemaEditError={setSchemaEditError}
              schemaFile={schemaFile} setSchemaFile={setSchemaFile}
              previewData={previewData}
              saveSchemaEdit={saveSchemaEdit} uploadSchema={uploadSchema} generateOnce={generateOnce}
            />
          )}
          {page === "visualization" && (
            <VisualizationPage grafanaDashboard={grafanaDashboard} setGrafanaDashboard={setGrafanaDashboard} />
          )}
        </div>
      </main>

      <ToastContainer toasts={toasts} />
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
