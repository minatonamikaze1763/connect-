export function parseContacts(text) {
  const records = [];
  let row = [];
  let field = "";
  let state = "start";
  const source = text.replace(/^\uFEFF/, "");
  for (let index = 0; index <= source.length; index += 1) {
    const char = source[index];
    if (state === "quoted") {
      if (char === undefined) throw new Error("Unclosed CSV quote.");
      if (char !== '"') field += char;
      else if (source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else state = "closed";
    } else if (char === "," || char === "\n" || char === "\r" || char === undefined) {
      row.push(field);
      field = "";
      state = "start";
      if (char !== ",") {
        if (row.some(value => value.trim())) records.push(row);
        if (records.length > 101) throw new Error("Import up to 100 contacts per file.");
        if (char === "\r" && source[index + 1] === "\n") index += 1;
        row = [];
      }
    } else if (char === '"' && state === "start") {
      state = "quoted";
    } else {
      if (state === "closed" || char === '"') throw new Error("Invalid CSV quoting.");
      field += char;
      state = "text";
    }
  }
  const header = records.shift()?.map(value => value.trim().toLowerCase()) || [];
  const nameColumn = header.indexOf("name");
  const phoneColumn = header.indexOf("phone");
  if (nameColumn < 0 || phoneColumn < 0 || new Set(header).size !== header.length) {
    throw new Error("Use unique CSV headers with name and phone columns.");
  }
  if (!records.length || records.some(cells => cells.length !== header.length)) {
    throw new Error("Provide contact rows with the same number of fields as the header.");
  }
  return records.map(cells => ({ name: cells[nameColumn], phone: cells[phoneColumn] }));
}

export function contactCsv(items) {
  const fields = ["name", "phone", "consent_source", "consent_at", "consent_purpose", "opted_out_at"];
  const escape = value => {
    const raw = String(value ?? "");
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return [fields.join(","), ...items.map(item => fields.map(field => escape(item[field])).join(","))].join("\r\n");
}
