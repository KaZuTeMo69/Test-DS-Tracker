import { describe, expect, it } from "vitest";
import { mapColumns, missingChoices, rowsToStores, storeColumnFields } from "./importer";
import { COLUMN_CHOICES_KEY, loadColumnChoices, saveColumnChoices, toColumnChoices } from "./columnChoices";

const memoryStorage = (data: Record<string, string> = {}) => ({
  data,
  getItem: (k: string) => data[k] ?? null,
  setItem: (k: string, v: string) => void (data[k] = v),
  removeItem: (k: string) => void delete data[k],
});

// A sheet named another way: nothing here matches the app's header words
const HEADERS = ["الفرع", "المدينة", "Monthly Lease", "Yearly Lease", "Opening", "Term", "Y", "X"];
const ROWS = [["Olaya", "Riyadh", "15000", "180000", "2025-03-01", "2", "24.7", "46.68"]];

describe("columns chosen by hand", () => {
  it("a sheet named another way can't be read automatically", () => {
    expect(() => rowsToStores(HEADERS, ROWS)).toThrow('Couldn\'t find a "Store Name" column');
  });

  it("is read with the chosen columns, Arabic headers included; the rest is still found by header", () => {
    const [s] = rowsToStores(HEADERS, ROWS, {
      name: "الفرع",
      city: "المدينة",
      rentAnnual: "Yearly Lease",
      startDate: "Opening",
      duration: "Term",
      lat: "Y",
      lng: "X",
    });
    expect(s).toMatchObject({ name: "Olaya", city: "Riyadh", rentSARAnnual: 180000, lat: 24.7, lng: 46.68 });
    expect(s.endDate).toBe("28 Feb 2027");
  });

  it("keeps stores with Arabic names, and still skips a header row repeated in the data", () => {
    const rows = [
      ["العليا", "Riyadh"],
      ["الملقا", "Riyadh"],
      ["الفرع", "المدينة"],
      ["Olaya", "Riyadh"],
    ];
    const stores = rowsToStores(["الفرع", "City"], rows, { name: "الفرع" });
    expect(stores.map((s) => s.name)).toEqual(["العليا", "الملقا", "Olaya"]);
    // A header in two languages: the Latin part alone doesn't make a name the header
    const mixed = rowsToStores(["اسم Store Name"], [["متجر Store Name"], ["اسم  store-name"]]);
    expect(mixed.map((s) => s.name)).toEqual(["متجر Store Name"]);
  });

  it("goes by the header, not the position, so columns can move; case and spaces don't matter", () => {
    const moved = ["X", "Y", "Term", " opening ", "Yearly Lease", "الفرع"];
    const col = mapColumns(moved, [], { name: "الفرع", startDate: "Opening", lat: "Y", lng: "X" });
    expect([col.name, col.startDate, col.lat, col.lng]).toEqual([5, 3, 1, 0]);
  });

  it("a chosen column isn't also taken by another field; 'not in this sheet' reads nothing", () => {
    const headers = ["Store Name", "Rent", "Annual Rent"];
    // Without choices, "Annual Rent" is the annual rent. Choosing "Rent" for it leaves "Annual Rent" unread
    expect(mapColumns(headers).rentAnnual).toBe(2);
    expect(mapColumns(headers, [], { rentAnnual: "Rent" }).rentAnnual).toBe(1);
    expect(mapColumns(headers, [], { rentAnnual: null }).rentAnnual).toBe(-1);
  });

  it("a chosen header that's gone is reported, and the field is found automatically", () => {
    const headers = ["Store Name", "City"];
    expect(missingChoices(headers, { city: "Town", name: "store name", dsCode: null })).toEqual(["city"]);
    expect(mapColumns(headers, [], { city: "Town" }).city).toBe(1);
  });

  it("a row copied for the sheet follows the chosen columns", () => {
    expect(storeColumnFields(HEADERS, { name: "الفرع", city: "المدينة" }).slice(0, 2)).toEqual(["name", "city"]);
  });
});

describe("saving choices per sheet", () => {
  it("keeps each sheet's choices apart, and forgets a sheet left with none", () => {
    const storage = memoryStorage();
    saveColumnChoices("SHEET_A", { name: "الفرع", lat: "Y" }, storage);
    saveColumnChoices("SHEET_B", { city: null }, storage);
    expect(loadColumnChoices("SHEET_A", storage)).toEqual({ name: "الفرع", lat: "Y" });
    expect(loadColumnChoices("SHEET_B", storage)).toEqual({ city: null });
    expect(loadColumnChoices("OTHER", storage)).toEqual({});
    saveColumnChoices("SHEET_A", {}, storage);
    saveColumnChoices("SHEET_B", {}, storage);
    expect(storage.data[COLUMN_CHOICES_KEY]).toBeUndefined();
  });

  it("reads only known fields and real headers from what's saved", () => {
    expect(toColumnChoices({ name: "Branch", bogus: "x", city: "", lat: 5, lng: null })).toEqual({
      name: "Branch",
      lng: null,
    });
    expect(loadColumnChoices("S", memoryStorage({ [COLUMN_CHOICES_KEY]: "not json" }))).toEqual({});
  });
});
