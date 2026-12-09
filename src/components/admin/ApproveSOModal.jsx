import { useState } from "react";
import { fileUrl } from "../../lib/roles";

const ApproveSOModal = ({ order, onClose, onSuccess }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [purchaseOrderReviewed, setPurchaseOrderReviewed] = useState(false);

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
        body: JSON.stringify({ status, reason, purchaseOrderReviewed }),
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
      <div role="dialog" aria-modal="true" aria-labelledby="so-review-title" className="bg-card border border-gray-200 rounded-lg w-full max-w-lg text-heading shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h2 id="so-review-title" className="text-lg font-semibold text-brand">Review {order.orderNumber}</h2>
          <button type="button" aria-label="Close review" onClick={onClose} disabled={busy}>✕</button>
        </div>
        <div className="p-5 space-y-4 text-sm">
          <p className="font-semibold">{order.finalQuote?.subject} · {order.finalQuote?.account?.accountName}</p>
          <p>Check the products, quantities, unit prices and taxes against the confirmed quote.</p>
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
          <button className="btn-secondary" onClick={() => decide("Returned")} disabled={busy || !reason.trim()}>Return to Sales</button>
          <button className="btn-secondary" onClick={() => decide("Rejected")} disabled={busy || !reason.trim()}>Reject</button>
          <button className="btn-primary" onClick={() => decide("Accepted")} disabled={busy || (Boolean(order.purchaseOrder?.url) && !purchaseOrderReviewed)}>Approve</button>
        </div>
      </div>
    </div>
  );
};

export default ApproveSOModal;
