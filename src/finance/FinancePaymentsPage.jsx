import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import LookupPicker from "../components/lists/LookupPicker";
import StatusBadge from "../components/StatusBadge";

export default function FinancePaymentsPage() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [party, setParty] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [allocated, setAllocated] = useState({});
  const [form, setForm] = useState({
    direction: "inbound",
    method: "bank",
    cashAccountCode: "1110",
    amount: "",
    currency: "PKR",
    date: new Date().toISOString().slice(0, 10),
    notes: "",
    bankReference: "",
    chequeNumber: "",
    fxRateToPKR: "",
  });

  const load = useCallback(async () => {
    const data = await api("finance/ledger/payments?limit=50");
    setItems(data.data || []);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, [load]);

  const partyId = party?._id;
  useEffect(() => {
    let active = true;
    setAllocated({});
    setDocuments([]);
    if (partyId) {
      const params = new URLSearchParams({ partyId, direction: form.direction, currency: form.currency });
      api(`finance/ledger/allocatable?${params}`).then((data) => {
        if (active) setDocuments(data.data || []);
      }).catch((err) => { if (active) setError(err.message); });
    }
    return () => { active = false; };
  }, [partyId, form.direction, form.currency]);

  const allocations = documents.filter((doc) => Number(allocated[doc._id]) > 0).map((doc) => ({
    documentId: doc._id,
    documentType: form.direction === "inbound" ? "invoice" : "vendor_bill",
    amount: Number(allocated[doc._id]),
  }));

  const submit = async (e) => {
    e.preventDefault();
    if (!party?._id || !form.amount) return;
    setSaving(true);
    setError("");
    try {
      await api("finance/ledger/payments", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          partyId: party._id,
          amount: Number(form.amount),
          allocations,
          post: true,
        }),
      });
      setForm({ ...form, amount: "", notes: "", bankReference: "", chequeNumber: "" });
      setParty(null);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const paymentAction = async (id, action) => {
    try {
      await api(`finance/ledger/payments/${id}/${action}`, { method: "PATCH" });
      await load();
    } catch (err) { setError(err.message); }
  };

  return (
    <div className="page">
      <div>
        <h1 className="page-title">Payments</h1>
        <p className="page-subtitle">
          Allocate receipts and payments to outstanding invoices or vendor bills.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-lg text-sm">
          {error}
        </div>
      )}

      <form onSubmit={submit} className="card p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <select
          className="input"
          value={form.direction}
          onChange={(e) => {
            setForm({ ...form, direction: e.target.value });
            setParty(null);
          }}
        >
          <option value="inbound">Customer receipt</option>
          <option value="outbound">Vendor payment</option>
        </select>
        {form.direction === "inbound" ? (
          <LookupPicker
            placeholder="Customer account"
            endpoint="account/lookup"
            value={party}
            displayValue={party?.accountName || ""}
            onSelect={setParty}
          />
        ) : (
          <LookupPicker
            placeholder="Vendor"
            endpoint="vendors/get"
            value={party}
            displayValue={party?.name || ""}
            onSelect={setParty}
          />
        )}
        <input
          className="input"
          type="number"
          min="0.01"
          step="0.01"
          placeholder="Amount"
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: e.target.value })}
        />
        <select
          className="input"
          value={form.currency}
          onChange={(e) => setForm({ ...form, currency: e.target.value, method: e.target.value === "USD" && form.method === "cash" ? "bank" : form.method, cashAccountCode: e.target.value === "USD" ? "1120" : form.method === "cash" ? "1100" : "1110" })}
        >
          <option>PKR</option>
          <option>USD</option>
        </select>
        <select
          className="input"
          value={form.method}
          onChange={(e) => setForm({ ...form, method: e.target.value, cashAccountCode: e.target.value === "cash" ? "1100" : form.currency === "USD" ? "1120" : "1110" })}
        >
          {form.currency === "PKR" && <option value="cash">Cash</option>}
          <option value="bank">Bank</option>
          <option value="cheque">Cheque</option>
          <option value="online">Online</option>
        </select>
        <select
          className="input"
          value={form.cashAccountCode}
          onChange={(e) => setForm({ ...form, cashAccountCode: e.target.value })}
        >
          {form.currency === "USD" ? <option value="1120">1120 Bank USD</option> : form.method === "cash" ? <option value="1100">1100 Cash</option> : <option value="1110">1110 Bank PKR</option>}
        </select>
        <input
          className="input"
          type="date"
          value={form.date}
          onChange={(e) => setForm({ ...form, date: e.target.value })}
        />
        <label className="text-sm">
          {form.method === "cheque" ? "Cheque number" : "Payment reference"}
          <input className="input w-full" required maxLength={100} value={form.method === "cheque" ? form.chequeNumber : form.bankReference} onChange={(e) => setForm({ ...form, [form.method === "cheque" ? "chequeNumber" : "bankReference"]: e.target.value })} />
        </label>
        {form.currency === "USD" && <label className="text-sm">PKR per USD<input className="input w-full" type="number" step="any" min="1.00001" required value={form.fxRateToPKR} onChange={(e) => setForm({ ...form, fxRateToPKR: e.target.value })} /></label>}
        {partyId && <fieldset className="md:col-span-3 grid gap-2">
          <legend>Allocate this payment</legend>
          {!documents.length && <p className="text-sm text-bodyText">No outstanding documents in this currency.</p>}
          {documents.map((doc) => <label key={doc._id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{doc.invoiceNumber || doc.billNumber} · {form.currency} {doc.balanceDue.toLocaleString()} due</span>
            <input className="input" type="number" min="0" max={doc.balanceDue} step="0.01" value={allocated[doc._id] || ""} onChange={(e) => setAllocated({ ...allocated, [doc._id]: e.target.value })} />
          </label>)}
        </fieldset>}
        <input
          className="input md:col-span-2"
          placeholder="Notes"
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
        />
        <button className="btn-primary" disabled={saving || !allocations.length || Math.round(allocations.reduce((sum, line) => sum + line.amount, 0) * 100) !== Math.round(Number(form.amount) * 100)}>
          {saving ? "Saving..." : "Record & post"}
        </button>
      </form>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Number</th>
              <th>Direction</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Date</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p._id}>
                <td className="font-medium">{p.paymentNumber}</td>
                <td>{p.direction}</td>
                <td>
                  {p.currency} {p.amount?.toLocaleString()}
                </td>
                <td>
                  <StatusBadge value={p.status} />
                </td>
                <td>{new Date(p.date).toLocaleDateString()}</td>
                <td>
                  {p.status === "draft" && <button type="button" className="mr-3 text-brand" onClick={() => paymentAction(p._id, "post")}>Post</button>}
                  {p.status !== "void" && (
                    <button
                      type="button"
                      className="text-red-600 text-sm hover:underline"
                      onClick={() => paymentAction(p._id, "void")}
                    >
                      Void
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan="6" className="text-center py-8 text-bodyText">
                  No payments yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
