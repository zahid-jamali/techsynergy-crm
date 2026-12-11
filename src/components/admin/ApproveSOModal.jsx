import { useState } from "react";
import { fileUrl } from "../../lib/roles";
import { api } from "../../lib/api";
import { fmtMoney } from "../../lib/format";

function TaxFields({ taxes, onChange, label }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-medium">{label}</legend>
      {taxes.map((tax, index) => (
        <div className="flex flex-wrap items-end gap-2" key={index}>
          <label className="flex-1 min-w-28">Tax name
            <input className="input w-full" required value={tax.tax} onChange={(e) => onChange(taxes.map((t, i) => i === index ? { ...t, tax: e.target.value } : t))} />
          </label>
          <label className="w-24">Rate (%)
            <input className="input w-full" type="number" min="0" step="any" required value={tax.percent} onChange={(e) => onChange(taxes.map((t, i) => i === index ? { ...t, percent: e.target.value } : t))} />
          </label>
          <button type="button" className="btn-secondary" aria-label={`Remove ${label.toLowerCase()} ${index + 1}`} onClick={() => onChange(taxes.filter((_, i) => i !== index))}>Remove</button>
        </div>
      ))}
      <button type="button" className="text-brand underline" onClick={() => onChange([...taxes, { tax: "", percent: "" }])}>Add tax</button>
    </fieldset>
  );
}

const ApproveSOModal = ({ order: initialOrder, onClose, onSuccess }) => {
  const [order, setOrder] = useState(initialOrder);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [purchaseOrderReviewed, setPurchaseOrderReviewed] = useState(false);
  const [pricing, setPricing] = useState(null);
  const [correctionReason, setCorrectionReason] = useState("");

  const startPricing = () => {
    setError("");
    setCorrectionReason("");
    setPricing({
      products: order.products.map(({ listPrice, Tax }) => ({ listPrice, Tax: Tax || [] })),
      otherTax: order.otherTax || [],
    });
  };

  const savePricing = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { data } = await api(`orders/${order._id}/finance-pricing`, {
        method: "PATCH",
        body: JSON.stringify({ ...pricing, reason: correctionReason, updatedAt: order.updatedAt || null }),
      });
      setOrder({ ...order, ...data, finalQuote: order.finalQuote, createdBy: order.createdBy });
      setPurchaseOrderReviewed(false);
      setPricing(null);
      onSuccess();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const changeLine = (index, fields) => setPricing({
    ...pricing,
    products: pricing.products.map((line, i) => i === index ? { ...line, ...fields } : line),
  });

  const decide = async (status) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${process.env.REACT_APP_BACKEND_URL}orders/${order._id}/approval`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          authorization: `Bearer ${sessionStorage.getItem("token")}`,
        },
        body: JSON.stringify({ status, reason, purchaseOrderReviewed, updatedAt: order.updatedAt || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error([data.msg || "Failed to update sales order", ...(data.differences || [])].join(". "));
      }
      onSuccess(data);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-heading/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="so-review-title" className="bg-card border border-gray-200 rounded-lg w-full max-w-xl max-h-[90vh] overflow-y-auto text-heading shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h2 id="so-review-title" className="text-lg font-semibold text-brand">Review {order.orderNumber}</h2>
          <button type="button" aria-label="Close review" onClick={onClose} disabled={busy}>✕</button>
        </div>
        <div className="p-5 space-y-4 text-sm">
          <p className="font-semibold">{order.finalQuote?.subject} · {order.finalQuote?.account?.accountName}</p>
          <p>Check the products, quantities, unit prices and taxes against the confirmed quote.</p>
          <div className="space-y-1 text-sm">
            {order.products.map((line, index) => (
              <p key={index}>{line.productName} · {line.quantity} × {fmtMoney(line.listPrice, order.currency)}
                {line.Tax?.map((tax) => ` · ${tax.tax} ${tax.percent}%`)}</p>
            ))}
            {order.otherTax?.map((tax, index) => <p key={index}>{tax.tax} · {tax.percent}%</p>)}
            <p className="font-semibold">Current total {fmtMoney(order.grandTotal, order.currency)}</p>
            {order.financePricingEditedBy?.name && <p className="text-brand">Pricing updated by {order.financePricingEditedBy.name}</p>}
          </div>
          {!pricing && <button type="button" className="btn-secondary" disabled={busy} onClick={startPricing}>Edit prices and taxes</button>}
          {pricing && (
            <form onSubmit={savePricing} className="border rounded p-3">
              <fieldset disabled={busy} className="space-y-4">
                {pricing.products.map((line, index) => (
                  <div key={index} className="space-y-2 border-b pb-3">
                    <p className="font-medium">{order.products[index].productName} · Qty {order.products[index].quantity}</p>
                    <label className="block">Unit price ({order.currency})
                      <input className="input w-full" type="number" min="0" step="any" required value={line.listPrice} onChange={(e) => changeLine(index, { listPrice: e.target.value })} />
                    </label>
                    <TaxFields label="Line taxes" taxes={line.Tax} onChange={(Tax) => changeLine(index, { Tax })} />
                  </div>
                ))}
                <TaxFields label="Order taxes" taxes={pricing.otherTax} onChange={(otherTax) => setPricing({ ...pricing, otherTax })} />
                <label className="block">Correction reason
                  <textarea className="input w-full" rows={2} required maxLength={1000} value={correctionReason} onChange={(e) => setCorrectionReason(e.target.value)} />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button className="btn-primary" type="submit">Save correction</button>
                  <button className="btn-secondary" type="button" onClick={() => { setPricing(null); setError(""); }}>Discard edits</button>
                </div>
              </fieldset>
            </form>
          )}
          {order.finalQuote?._id && (
            <a className="inline-block text-brand underline" href={`${process.env.REACT_APP_BACKEND_URL}quotes/${order.finalQuote._id}/pdf`} target="_blank" rel="noreferrer">Open confirmed quote</a>
          )}
          {order.purchaseOrder?.url && (
            <div className="space-y-2">
              <a className="text-brand underline" href={fileUrl(order.purchaseOrder.url)} target="_blank" rel="noreferrer">Open customer PO</a>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={purchaseOrderReviewed} onChange={(e) => setPurchaseOrderReviewed(e.target.checked)} />
                I checked that the attached PO matches the order.
              </label>
            </div>
          )}
          <label className="block">
            Review notes (required to return or reject)
            <textarea className="input mt-1 w-full" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          {error && <p role="alert" className="text-red-600">{error}</p>}
        </div>
        <div className="flex flex-wrap justify-end gap-2 p-4 border-t border-gray-200">
          <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn-secondary" onClick={() => decide("Returned")} disabled={busy || !!pricing || !reason.trim()}>Return to Sales</button>
          <button className="btn-secondary" onClick={() => decide("Rejected")} disabled={busy || !!pricing || !reason.trim()}>Reject</button>
          <button className="btn-primary" onClick={() => decide("Accepted")} disabled={busy || !!pricing || (Boolean(order.purchaseOrder?.url) && !purchaseOrderReviewed)}>Approve</button>
        </div>
      </div>
    </div>
  );
};

export default ApproveSOModal;
