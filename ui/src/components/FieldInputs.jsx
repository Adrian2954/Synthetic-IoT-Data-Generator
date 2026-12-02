import { ALL_FIELDS, DISTRIBUTION_HINTS } from "../constants";
import { NumberInput, SelectInput } from "./FormInputs";

export function DistributionHint({ distribution }) {
  const hint = DISTRIBUTION_HINTS[distribution];
  if (!hint) return null;
  return <p className="text-[15px] text-on-surface-variant leading-relaxed">{hint}</p>;
}

export function ArInputs({ cfg, fieldName, updateFieldCfg }) {
  const dist = cfg?.distribution;
  if (!["ar", "ma", "arma", "arima"].includes(dist)) return null;

  const hasAR = dist === "ar" || dist === "arma" || dist === "arima";
  const hasMA = dist === "ma" || dist === "arma" || dist === "arima";
  const hasD  = dist === "arima";

  return (
    <>
      {hasAR && (
        <>
          <NumberInput
            label="AR rád (p)"
            value={cfg?.ar_order ?? 1}
            step={1} min={1} max={5}
            onChange={(v) => updateFieldCfg(fieldName, { ar_order: Math.max(1, v) })}
          />
          <label className="flex flex-col gap-xs">
            <span className="text-[16px] text-on-surface-variant">Koeficienty φ (čiarkou oddelené)</span>
            <input
              className="w-full rounded-lg border border-outline-variant bg-surface-container-high px-3 py-2 text-on-surface font-mono text-[15px]"
              type="text"
              placeholder="napr. 0.9  alebo  1.5, -0.7"
              value={cfg?.ar_coefficients ?? "0.9"}
              onChange={(e) => updateFieldCfg(fieldName, { ar_coefficients: e.target.value })}
            />
            <span className="text-[15px] text-on-surface-variant">Pre stacionaritu: |Σφ| &lt; 1</span>
          </label>
        </>
      )}
      {hasD && (
        <NumberInput
          label="Rád diferenciácie (d)"
          value={cfg?.d_order ?? 1}
          step={1} min={0} max={2}
          onChange={(v) => updateFieldCfg(fieldName, { d_order: Math.min(2, Math.max(0, v)) })}
        />
      )}
      {hasMA && (
        <>
          <NumberInput
            label="MA rád (q)"
            value={cfg?.ma_order ?? 1}
            step={1} min={0} max={5}
            onChange={(v) => updateFieldCfg(fieldName, { ma_order: Math.max(0, v) })}
          />
          {(cfg?.ma_order ?? 1) > 0 && (
            <label className="flex flex-col gap-xs">
              <span className="text-[16px] text-on-surface-variant">Koeficienty θ (čiarkou oddelené)</span>
              <input
                className="w-full rounded-lg border border-outline-variant bg-surface-container-high px-3 py-2 text-on-surface font-mono text-[15px]"
                type="text"
                placeholder="napr. 0.3  alebo  0.5, -0.2"
                value={cfg?.ma_coefficients ?? "0.3"}
                onChange={(e) => updateFieldCfg(fieldName, { ma_coefficients: e.target.value })}
              />
              <span className="text-[15px] text-on-surface-variant">Pre invertibilitu: |Σθ| &lt; 1</span>
            </label>
          )}
        </>
      )}
    </>
  );
}

export function CorrelatedInputs({ cfg, fieldName, updateFieldCfg, selectedFields }) {
  if (cfg?.distribution !== "correlated") return null;
  const others = ALL_FIELDS.filter(f => f !== fieldName && selectedFields.has(f));
  return (
    <>
      <SelectInput
        label="Correlate with"
        value={cfg?.correlation_with ?? (others[0] || "")}
        options={others.length
          ? others.map(f => ({ value: f, label: f.replace(/_/g, " ") }))
          : [{ value: "", label: "— no other fields selected —" }]}
        onChange={(v) => updateFieldCfg(fieldName, { correlation_with: v })}
      />
      <NumberInput
        label="Correlation coefficient"
        value={cfg?.correlation ?? 0.5}
        step={0.1}
        min={-1}
        max={1}
        onChange={(v) => updateFieldCfg(fieldName, { correlation: v })}
      />
    </>
  );
}
