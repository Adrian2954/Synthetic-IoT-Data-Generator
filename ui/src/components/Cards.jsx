import { TextInput, NumberInput } from "./FormInputs";

const toggleButtonBase =
  "px-3 py-1.5 rounded-lg border border-outline-variant text-[16px] font-mono-data transition-colors";

export function CommunicationCard({ useMqtt, setUseMqtt, useHttp, setUseHttp, httpEndpoint, onHttpEndpointChange, onApply }) {
  return (
    <div className="bg-surface-container-low border border-outline-variant p-lg rounded-lg flex flex-col gap-md">
      <div className="flex justify-between items-start">
        <span className="text-on-surface font-label-sm uppercase font-bold">Communication</span>
        <span className="material-symbols-outlined text-tertiary text-[20px]">sensors</span>
      </div>
      <div className="flex flex-wrap gap-xs">
        <button
          className={`${toggleButtonBase} ${useMqtt ? "bg-primary text-on-primary" : "bg-surface-container-highest text-on-surface-variant hover:text-on-surface"}`}
          onClick={() => setUseMqtt((p) => !p)}
        >
          MQTT
        </button>
        <button
          className={`${toggleButtonBase} ${useHttp ? "bg-primary text-on-primary" : "bg-surface-container-highest text-on-surface-variant hover:text-on-surface"}`}
          onClick={() => setUseHttp((p) => !p)}
        >
          HTTP
        </button>
      </div>
      <TextInput
        label="HTTP endpoint"
        value={httpEndpoint}
        placeholder=""
        onChange={onHttpEndpointChange}
      />
      <button
        className="w-full px-4 py-2 rounded-lg border border-outline-variant bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors"
        onClick={onApply}
      >
        Apply communication settings
      </button>
    </div>
  );
}

export function FrequencyCard({ frequency, onFrequencyChange, showPacketLoss = false, packetLossPct, onPacketLossChange }) {
  return (
    <div className="bg-surface-container-low border border-outline-variant p-lg rounded-lg flex flex-col gap-md">
      <div className="flex justify-between items-start">
        <span className="text-on-surface font-label-sm uppercase font-bold">Frequency</span>
        <span className="material-symbols-outlined text-on-surface-variant text-[20px]">timer</span>
      </div>
      <NumberInput
        label="Interval (seconds)"
        value={frequency}
        step={0.025}
        min={0.025}
        onChange={onFrequencyChange}
      />
      {showPacketLoss && (
        <>
          <NumberInput
            label="Packet loss (%)"
            value={packetLossPct ?? 0}
            step={0.5}
            min={0}
            max={100}
            onChange={onPacketLossChange}
          />
          <p className="text-[15px] text-on-surface-variant leading-relaxed">
            Simulates network anomalies — each tick has a chance of being dropped entirely. No data is stored or sent. Use to generate gaps and test fault-tolerance scenarios.
          </p>
          {(packetLossPct ?? 0) > 0 && (
            <p className="text-[15px] text-primary">
              {packetLossPct}% of ticks will be dropped.
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function ActiveSchemaCard({ activeSchema, onRefresh, onUnset }) {
  return (
    <div className="bg-surface-container-low border border-outline-variant p-lg rounded-lg flex flex-col gap-md">
      <div className="flex justify-between items-start">
        <span className="text-on-surface font-label-sm uppercase font-bold">Active Schema</span>
        <span className="material-symbols-outlined text-primary text-[20px]">schema</span>
      </div>
      <div className="flex gap-xs">
        <button
          className="px-3 py-1.5 rounded-lg border border-outline-variant text-[16px] text-on-surface-variant hover:text-on-surface transition-colors"
          onClick={onRefresh}
        >
          Refresh
        </button>
        <button
          className="px-3 py-1.5 rounded-lg border border-outline-variant text-[16px] text-on-surface-variant hover:text-on-surface transition-colors"
          onClick={onUnset}
        >
          Unset
        </button>
      </div>
      <div className="rounded-lg border border-outline-variant bg-surface-container-high p-md max-h-48 overflow-auto custom-scrollbar">
        {activeSchema ? (
          <pre className="text-[16px] text-on-surface whitespace-pre-wrap">
            {JSON.stringify(activeSchema, null, 2)}
          </pre>
        ) : (
          <p className="text-[16px] text-on-surface-variant">No active schema loaded.</p>
        )}
      </div>
    </div>
  );
}
