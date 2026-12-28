export function renderRows(body, columns, rows, actions) {
  body.replaceChildren();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const { value } of columns) tr.insertCell().textContent = value(row);
    if (actions) tr.insertCell().append(actions(row));
  }
}
