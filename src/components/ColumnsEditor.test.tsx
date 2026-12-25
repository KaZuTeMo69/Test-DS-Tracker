// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ColumnsEditor, { columnLetter } from "./ColumnsEditor";

afterEach(cleanup);

const HEADERS = ["الفرع", "City", "Yearly Lease"];
const ROWS = [["Olaya", "Riyadh", "180000"]];

describe("the Columns menu", () => {
  it("opens by itself when Store Name isn't found, and says so", () => {
    render(<ColumnsEditor headers={HEADERS} rows={ROWS} saved={{}} busy={false} onApply={() => {}} />);
    expect(screen.getByRole("button", { expanded: true }).textContent).toContain("Store Name missing");
    expect(screen.getByLabelText("Store Name *")).toBeTruthy();
    expect((screen.getByRole("button", { name: /Use these columns/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows what's found automatically with a sample, and applies the columns chosen", () => {
    const onApply = vi.fn();
    render(<ColumnsEditor headers={HEADERS} rows={ROWS} saved={{}} busy={false} onApply={onApply} />);
    const city = screen.getByLabelText("City") as HTMLSelectElement;
    expect(city.selectedOptions[0].textContent).toBe("Automatic: City · B");
    fireEvent.change(screen.getByLabelText("Store Name *"), { target: { value: "col:0" } });
    fireEvent.change(screen.getByLabelText("Annual Rent (without VAT)"), { target: { value: "col:2" } });
    fireEvent.change(screen.getByLabelText("Region"), { target: { value: "none" } });
    const nameRow = document.querySelector('[data-field="name"]')!;
    expect(nameRow.textContent).toContain("Olaya");
    fireEvent.click(screen.getByRole("button", { name: /Use these columns/ }));
    expect(onApply).toHaveBeenCalledWith({ name: "الفرع", rentAnnual: "Yearly Lease", region: null });
  });

  it("warns about a chosen column that's no longer in the sheet", () => {
    render(
      <ColumnsEditor
        headers={HEADERS}
        rows={ROWS}
        saved={{ name: "الفرع", city: "Town" }}
        busy={false}
        onApply={() => {}}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "City: the column chosen before isn't in the sheet any more",
    );
  });

  it("names columns as the spreadsheet does", () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnLetter)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
  });
});
