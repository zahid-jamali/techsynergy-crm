import { act, fireEvent, render, screen } from "@testing-library/react";
import { api } from "../lib/api";
import FbrLineTaxEditor from "./FbrLineTaxEditor";

jest.mock("../lib/api", () => ({ api: jest.fn() }));

test("loads dependent FBR references and saves the selected product tax profile", async () => {
  const responses = {
    provinces: [{ stateProvinceCode: 8, stateProvinceDesc: "SINDH" }],
    transtypecode: [{ transactioN_TYPE_ID: 24, transactioN_DESC: "Goods at Reduced Rate" }],
    SaleTypeToRate: [{ ratE_ID: 14, ratE_DESC: "1%" }],
    SroSchedule: [{ srO_ID: 7, srO_DESC: "EIGHTH SCHEDULE Table 1" }],
    SROItem: [{ srO_ITEM_ID: 19, srO_ITEM_DESC: "82" }],
  };
  api.mockImplementation(async (path) => {
    const name = path.split("?")[0].split("/").pop();
    return { data: responses[name] };
  });
  const line = { productName: "Monitor", description: "Model A", hsCode: "8528.5200", uoM: "Numbers, pieces, units" };
  const onApply = jest.fn();
  await act(async () => {
    render(<FbrLineTaxEditor line={line} fallback={{ saleType: "Goods at standard rate (default)", rate: "18%" }}
      invoiceDate="2026-09-14" sellerProvince="Sindh" onApply={onApply} onClose={jest.fn()} />);
  });

  const select = async (label, text, id) => {
    expect(screen.getByRole("option", { name: text })).toBeInTheDocument();
    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value: id } });
    });
  };
  await select("FBR sale type", "Goods at Reduced Rate", "24");
  await select("FBR rate", "1%", "14");
  await select("SRO / schedule", "EIGHTH SCHEDULE Table 1", "7");
  await select("SRO item serial", "82", "19");
  expect(api).toHaveBeenCalledWith("finance/fbr/reference/SaleTypeToRate?date=14-Sep-2026&transTypeId=24&originationSupplier=8");
  expect(api).toHaveBeenCalledWith("finance/fbr/reference/SroSchedule?date=14-Sep-2026&rate_id=14&origination_supplier_csv=8");
  expect(api).toHaveBeenCalledWith("finance/fbr/reference/SROItem?date=2026-09-14&sro_id=7");

  const tax = {
    saleType: "Goods at Reduced Rate", transactionTypeId: "24", rate: "1%", rateId: "14",
    sroScheduleNo: "EIGHTH SCHEDULE Table 1", sroId: "7", sroItemSerialNo: "82",
  };
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Apply and save for future invoices" }));
  });
  expect(onApply).toHaveBeenCalledWith(tax, true);
  expect(api).toHaveBeenCalledWith("finance/fbr/product-tax", {
    method: "PUT", body: expect.any(String),
  });
  const [, options] = api.mock.calls.find(([path]) => path === "finance/fbr/product-tax");
  expect(JSON.parse(options.body)).toEqual({ ...line, tax });
});
