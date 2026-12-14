import { useEffect, useState } from "react";
import { Alert, Field, Modal } from "../components/desk/ui";
import { api } from "../lib/api";
import { supportsReferenceRate } from "../lib/fbrTax";

const fbrDate = (date) => {
  const [year, , day] = date.split("-");
  const month = new Date(`${date}T00:00:00Z`).toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `${day}-${month}-${year}`;
};

function useReference(name, params, idKey, labelKey, enabled = true) {
  const path = enabled ? `finance/fbr/reference/${name}?${new URLSearchParams(params)}` : "";
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path) return;
    let active = true;
    api(path).then(({ data }) => {
      if (!Array.isArray(data)) throw new Error("FBR returned an invalid reference list.");
      const options = data.map((row) => {
        const fields = Object.fromEntries(Object.entries(row).map(([key, value]) => [key.toLowerCase(), value]));
        return { id: String(fields[idKey] ?? ""), label: String(fields[labelKey] ?? "").trim() };
      }).filter(({ id, label }) => id && label);
      if (active) setResult({ path, options });
    }).catch((error) => {
      if (active) setResult({ path, options: [], error: error.message });
    });
    return () => { active = false; };
  }, [path, idKey, labelKey]);
  return result?.path === path ? result : { options: [], loading: Boolean(path) };
}

function ReferenceSelect({ label, value, savedLabel, reference, placeholder, onChange, disabled }) {
  const { options, loading, error } = reference;
  return (
    <Field label={label}>
      <select className="input" aria-label={label} value={value || ""} disabled={disabled || loading || Boolean(error)}
        onChange={(event) => onChange(options.find(({ id }) => id === event.target.value))}>
        <option value="">{loading ? "Loading from FBR…" : placeholder}</option>
        {value && !options.some(({ id }) => id === value) && <option value={value} disabled>{savedLabel}</option>}
        {options.map(({ id, label: text }) => <option key={id} value={id}>{text}</option>)}
      </select>
    </Field>
  );
}

export default function FbrLineTaxEditor({ line, fallback, invoiceDate, sellerProvince, onApply, onClose }) {
  const [tax, setTax] = useState(line.tax || {});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const date = invoiceDate ? fbrDate(invoiceDate) : "";
  const types = useReference("transtypecode", {}, "transaction_type_id", "transaction_desc");
  const provinces = useReference("provinces", {}, "stateprovincecode", "stateprovincedesc");
  const province = provinces.options.find(({ label }) => label.toLowerCase() === sellerProvince?.trim().toLowerCase());
  const rates = useReference("SaleTypeToRate", {
    date, transTypeId: tax.transactionTypeId || "", originationSupplier: province?.id || "",
  }, "rate_id", "rate_desc", Boolean(date && province && tax.transactionTypeId));
  const schedules = useReference("SroSchedule", {
    date, rate_id: tax.rateId || "", origination_supplier_csv: province?.id || "",
  }, "sro_id", "sro_desc", Boolean(date && province && tax.rateId));
  const items = useReference("SROItem", {
    date: invoiceDate, sro_id: tax.sroId || "",
  }, "sro_item_id", "sro_item_desc", Boolean(invoiceDate && tax.sroId));
  const itemId = items.options.find(({ label }) => label === tax.sroItemSerialNo)?.id || "";
  const referenceError = [types, provinces, rates, schedules, items].find((reference) => reference.error)?.error;
  const valid = !referenceError && supportsReferenceRate(tax.rate) &&
    types.options.some(({ id, label }) => id === tax.transactionTypeId && label === tax.saleType) &&
    rates.options.some(({ id, label }) => id === tax.rateId && label === tax.rate) && !schedules.loading &&
    (!tax.sroId || schedules.options.some(({ id, label }) => id === tax.sroId && label === tax.sroScheduleNo)) &&
    (!tax.sroId || !items.loading) && (!tax.sroItemSerialNo || Boolean(itemId));
  const chooseType = (option) => setTax(option ? { transactionTypeId: option.id, saleType: option.label } : {});
  const chooseRate = (option) => setTax({
    transactionTypeId: tax.transactionTypeId, saleType: tax.saleType, rateId: option?.id, rate: option?.label,
  });
  const chooseSchedule = (option) => setTax({
    ...tax, sroId: option?.id || "", sroScheduleNo: option?.label || "", sroItemSerialNo: "",
  });

  const saveProduct = async () => {
    setSaving(true);
    setError("");
    try {
      const { productName, description, hsCode, uoM } = line;
      await api("finance/fbr/product-tax", { method: "PUT", body: JSON.stringify({ productName, description, hsCode, uoM, tax }) });
      onApply(tax, true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Product tax settings" subtitle={line.productName} onClose={saving ? undefined : onClose}>
      <div className="space-y-3">
        {!line.tax && <p className="text-sm text-bodyText">Invoice default is {fallback.saleType} · {fallback.rate}.</p>}
        {(error || referenceError) && <Alert type="error">{error || referenceError}</Alert>}
        {!referenceError && !provinces.loading && !province && <Alert type="error">Seller province could not be matched to FBR.</Alert>}
        <ReferenceSelect label="FBR sale type" value={tax.transactionTypeId} savedLabel={tax.saleType} reference={types}
          placeholder="Select sale type" onChange={chooseType} disabled={saving} />
        <ReferenceSelect label="FBR rate" value={tax.rateId} savedLabel={tax.rate} reference={rates}
          placeholder="Select rate" onChange={chooseRate} disabled={saving || !tax.transactionTypeId || !province} />
        {tax.rate && !supportsReferenceRate(tax.rate) && <Alert type="error">This FBR rate formula needs support in the CRM before it can be used.</Alert>}
        <ReferenceSelect label="SRO / schedule" value={tax.sroId} savedLabel={tax.sroScheduleNo} reference={schedules}
          placeholder={tax.rateId && !schedules.options.length ? "No schedule returned" : "None selected"} onChange={chooseSchedule}
          disabled={saving || !tax.rateId} />
        <ReferenceSelect label="SRO item serial" value={itemId} reference={items} placeholder="None selected"
          onChange={(option) => setTax({ ...tax, sroItemSerialNo: option?.label || "" })} disabled={saving || !tax.sroId} />
        {tax.sroItemSerialNo && !itemId && !items.loading && <p className="text-sm text-red-700">Saved serial {tax.sroItemSerialNo} is unavailable. Select the applicable serial or clear the schedule.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={saving} onClick={() => onApply(null)}>Use invoice default</button>
          <button type="button" className="btn-secondary" disabled={!valid || saving || !/^\d{4}\.\d{4}$/.test(line.hsCode) || !line.productName.trim()}
            onClick={saveProduct}>{saving ? "Saving…" : "Apply and save for future invoices"}</button>
          <button type="button" className="btn-primary" disabled={!valid || saving} onClick={() => onApply(tax)}>Apply to this line</button>
        </div>
      </div>
    </Modal>
  );
}
