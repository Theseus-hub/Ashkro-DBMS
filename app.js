
(() => {
 "use strict";

 // =========================================================
 // ASHKRO DATABASE CONFIGURATION
 // =========================================================

 const BASE_FIELDS = [
  "client_id",
  "client_first_name",
  "client_last_name",
  "client_other_names",
  "client_organization",
  "client_type",
  "client_date_added",
  "client_last_modified",
  "client_address",
  "client_country",
  "client_countryCodes",
  "client_contact_details",
  "client_numbers",
  "client_whatsapp",
  "client_emails",
  "client_budget",
  "client_sales_data",
  "client_financials",
  "client_internal_notes"
 ];

 const LABELS = {
  client_id: "Client ID",
  client_first_name: "First Name",
  client_last_name: "Last Name",
  client_other_names: "Other Names",
  client_organization: "Organization / Company",
  client_type: "Type",
  client_date_added: "Date Added",
  client_last_modified: "Last Modified",
  client_address: "Address",
  client_country: "Country",
  client_countryCodes: "Country Code",
  client_contact_details: "Contact Details",
  client_numbers: "Phone Number(s)",
  client_whatsapp: "WhatsApp",
  client_emails: "Email Address(es)",
  client_budget: "Budget",
  client_sales_data: "Sales Data",
  client_financials: "Financials",
  client_internal_notes: "Internal Notes"
 };

 const TYPES = ["Buyer", "Seller", "Tenant"];

 // Contact options shown above each phone number.
 // Only "WhatsApp" is stored separately (client_whatsapp).
 // All other numbers are saved unchanged in client_numbers.
 const NUMBER_TYPES = ["Phone", "WhatsApp", "Home", "Company"];

 const getEl = id => document.getElementById(id);

 let records = [];
 let extras = [];
 let selectedId = null;
 let deletedStack = [];

 let sortField = "client_id";
 let sortAsc = true;

 let page = 1;
 let pageSize = 100;

 let workbook = null;
 let workbookHandle = null;
 let workbookName = "";

 let ashkroInitialized = false;

 // =========================================================
 // GENERAL UTILITIES
 // =========================================================

 const escapeHtml = value =>
     String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
     }[character]));

 const today = () => new Date().toISOString().slice(0, 10);

 function normalizePhone(value) {
  if (Array.isArray(value)) {
   return value.map(String).filter(Boolean);
  }

  return String(value ?? "")
      .split(/\s*\|\s*|\s*;\s*/)
      .map(value => value.trim())
      .filter(Boolean);
 }

 function normalizeEmails(value) {
  if (Array.isArray(value)) {
   return value.map(String).filter(Boolean);
  }

  return String(value ?? "")
      .split(/\s*[,;|]\s*/)
      .map(value => value.trim())
      .filter(Boolean);
 }

 function normalizeRecord(source = {}) {
  const record = {};

  BASE_FIELDS.forEach(field => {
   record[field] = source[field] ?? "";
  });

  // Client IDs are text, for example ACN00001.
  record.client_id = String(source.client_id ?? "");

  record.client_numbers = normalizePhone(
      source.client_numbers ?? source.client_number ?? ""
  );

  record.client_whatsapp = normalizePhone(
      source.client_whatsapp ?? ""
  );

  record.client_emails = normalizeEmails(
      source.client_emails ?? ""
  );

  return {
   ...source,
   ...record
  };
 }

 // Temporary ID for an unsaved record.
 // Supabase generates the actual ACN ID.
 function nextId() {
  return "__new__" +
      Date.now() +
      "_" +
      Math.random().toString(36).slice(2);
 }

 function current() {
  return records.find(record =>
      String(record.client_id) === String(selectedId)
  );
 }

 function setFileState(text, ok = false) {
  getEl("fileState").textContent = text;
  getEl("fileState").classList.toggle("ok", ok);
 }

 function allSortFields() {
  return [
   ...BASE_FIELDS,
   ...extras.filter(field => !BASE_FIELDS.includes(field))
  ];
 }

 // =========================================================
 // INITIALIZE FORM SELECTS
 // =========================================================

 function initSelects() {
  getEl("f-client_type").innerHTML = TYPES.map(type =>
      `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`
  ).join("");

  getEl("sortField").innerHTML = allSortFields().map(field =>
      `<option value="${escapeHtml(field)}">${escapeHtml(
          LABELS[field] || field
      )}</option>`
  ).join("");

  const countries = window.ASHKRO_COUNTRIES || [
   ["Ghana", "+233"],
   ["Nigeria", "+234"],
   ["United Kingdom", "+44"],
   ["United States", "+1"],
   ["Canada", "+1"],
   ["Togo", "+228"],
   ["Côte d’Ivoire", "+225"],
   ["Other", ""]
  ];

  getEl("f-client_country").innerHTML =
      '<option value="">Select country…</option>' +
      countries.map(country =>
          `<option value="${escapeHtml(country[0])}" data-code="${escapeHtml(country[1])}">${escapeHtml(country[0])}</option>`
      ).join("");
 }

 // =========================================================
 // SEARCH, SORTING AND TABLE
 // =========================================================

 function visibleRecords() {
  const query = getEl("search").value.trim().toLowerCase();

  let data = records.filter(record => {
   if (!query) return true;

   return allSortFields().some(field => {
    const value =
        field === "client_numbers" ||
        field === "client_whatsapp" ||
        field === "client_emails"
            ? (record[field] || []).join(" ")
            : record[field];

    return String(value ?? "")
        .toLowerCase()
        .includes(query);
   });
  });

  data.sort((a, b) => {
   const av = a[sortField];
   const bv = b[sortField];

   const aa = Array.isArray(av)
       ? av.join(", ")
       : String(av ?? "");

   const bb = Array.isArray(bv)
       ? bv.join(", ")
       : String(bv ?? "");

   const numericA = Number(aa);
   const numericB = Number(bb);

   const cmp =
       !Number.isNaN(numericA) &&
       !Number.isNaN(numericB)
           ? numericA - numericB
           : aa.localeCompare(
               bb,
               undefined,
               {
                numeric: true,
                sensitivity: "base"
               }
           );

   return (sortAsc ? 1 : -1) * cmp;
  });

  return data;
 }

 function renderTable() {
  const data = visibleRecords();

  const pages = Math.max(
      1,
      Math.ceil(data.length / pageSize)
  );

  page = Math.min(page, pages);

  const start = (page - 1) * pageSize;
  const slice = data.slice(start, start + pageSize);

  const columns = [
   "client_id",
   "client_first_name",
   "client_last_name",
   "client_organization",
   "client_type",
   "client_country",
   "client_numbers",
   "client_whatsapp",
   "client_emails"
  ];

  getEl("tableHead").innerHTML = columns.map(field =>
      `<th>${escapeHtml(LABELS[field] || field)}</th>`
  ).join("");

  getEl("tableBody").innerHTML = "";

  slice.forEach(record => {
   const tr = document.createElement("tr");

   if (
       String(record.client_id) === String(selectedId)
   ) {
    tr.classList.add("selected");
   }

   tr.innerHTML = columns.map(field => {
    let value = record[field];

    if (Array.isArray(value)) {
     value = value.join(", ");
    }

    return `<td>${escapeHtml(value)}</td>`;
   }).join("");

   tr.onclick = () => {
    selectedId = record.client_id;
    render();
   };

   getEl("tableBody").appendChild(tr);
  });

  getEl("empty").hidden = !!slice.length;

  getEl("count").textContent =
      `${data.length} record${data.length === 1 ? "" : "s"} • ${records.length} total`;

  getEl("pageInfo").textContent =
      `Page ${page} of ${pages}`;

  getEl("firstPg").disabled =
      getEl("prevPg").disabled = page <= 1;

  getEl("nextPg").disabled =
      getEl("lastPg").disabled = page >= pages;
 }

 // =========================================================
 // MULTIPLE PHONE NUMBERS AND EMAILS
 // =========================================================

 function renderMulti(listId, values, type) {
  const list = getEl(listId);

  list.innerHTML = "";

  (values.length ? values : [""]).forEach((value, index) => {
   const row = document.createElement("div");

   row.className = "multi-row";

   const input = document.createElement("input");

   input.type = type === "email" ? "email" : "tel";
   input.value = value;

   input.placeholder =
       type === "email"
           ? "name@example.com"
           : "Phone number";

   input.dataset.multi = type;

   const remove = document.createElement("button");

   remove.type = "button";
   remove.className = "remove-item";
   remove.title = "Remove this entry";
   remove.textContent = "×";

   remove.onclick = () => {
    const values = readMulti(listId);

    values.splice(index, 1);

    renderMulti(listId, values, type);
   };

   row.append(input, remove);
   list.appendChild(row);
  });
 }

 // ---------------------------------------------------------
 // Phone numbers with a contact option (WhatsApp, Home, ...)
 // ---------------------------------------------------------

 // Build the dropdown rows from a record.
 function numberEntriesFromRecord(record) {
  const regular = (record.client_numbers || []).map(value => ({
   type: "Phone",
   value: String(value).trim()
  }));

  const whatsapp = (record.client_whatsapp || []).map(value => ({
   type: "WhatsApp",
   value: String(value).trim()
  }));

  return [...regular, ...whatsapp];
 }

 function renderNumbers(entries) {
  const list = getEl("numbersList");

  list.innerHTML = "";

  (entries.length ? entries : [{ type: "Phone", value: "" }])
      .forEach((entry, index) => {
       const wrapper = document.createElement("div");
       wrapper.className = "number-row";

       const select = document.createElement("select");
       select.className = "number-type";
       select.title = "Contact option";

       select.innerHTML = NUMBER_TYPES.map(type =>
           `<option value="${type}">${type}</option>`
       ).join("");

       select.value = NUMBER_TYPES.includes(entry.type)
           ? entry.type
           : "Phone";

       const row = document.createElement("div");
       row.className = "multi-row";

       const input = document.createElement("input");
       input.type = "tel";
       input.value = entry.value;
       input.placeholder = "Phone number";
       input.dataset.multi = "tel";

       const remove = document.createElement("button");
       remove.type = "button";
       remove.className = "remove-item";
       remove.title = "Remove this entry";
       remove.textContent = "×";

       remove.onclick = () => {
        const entries = readNumberEntries(false);

        entries.splice(index, 1);

        renderNumbers(entries);
       };

       row.append(input, remove);
       wrapper.append(select, row);
       list.appendChild(wrapper);
      });
 }

 // Read the rows. When skipBlank is true, empty numbers are dropped.
 function readNumberEntries(skipBlank = true) {
  const entries = [
   ...getEl("numbersList").querySelectorAll(".number-row")
  ].map(row => ({
   type: row.querySelector("select").value,
   value: row.querySelector("input").value.trim()
  }));

  return skipBlank
      ? entries.filter(entry => entry.value)
      : entries;
 }

 // WhatsApp numbers go to client_whatsapp.
 // Everything else goes to client_numbers.
 function splitNumberEntries(entries) {
  const numbers = [];
  const whatsapp = [];

  entries.forEach(entry => {
   if (entry.type === "WhatsApp") {
    whatsapp.push(entry.value);
   } else {
    numbers.push(entry.value);
   }
  });

  return { numbers, whatsapp };
 }

 function readMulti(listId) {
  return [
   ...getEl(listId).querySelectorAll("input")
  ]
      .map(input => input.value.trim())
      .filter(Boolean);
 }

 // =========================================================
 // CLIENT FORM
 // =========================================================

 function loadForm() {
  const record = current();

  getEl("formArea").hidden = !record;

  if (!record) {
   getEl("detailTitle").textContent = "Client Details";
   getEl("recordBadge").textContent = "";
   return;
  }

  BASE_FIELDS.forEach(field => {
   const element = getEl("f-" + field);

   if (!element) return;

   if (
       field === "client_numbers" ||
       field === "client_whatsapp" ||
       field === "client_emails"
   ) {
    return;
   }

   if (field === "client_id" && record._isNew) {
    element.value = "";
    element.placeholder = "Automatically assigned when saved";
   } else {
    element.value = record[field] ?? "";
    element.placeholder = "";
   }
  });

  renderNumbers(numberEntriesFromRecord(record));

  renderMulti(
      "emailsList",
      record.client_emails || [],
      "email"
  );

  getEl("detailTitle").textContent = [
   record.client_first_name,
   record.client_last_name,
   record.client_other_names
  ]
      .filter(Boolean)
      .join(" ") || "Client Details";

  getEl("recordBadge").textContent =
      record.client_type || "Client";

  getEl("f-client_countryCodes").value =
      countryCode(record.client_country);

  renderExtras(record);
 }

 function countryCode(country) {
  const option = [
   ...getEl("f-client_country").options
  ].find(option => option.value === country);

  return option?.dataset.code || "";
 }

 function renderExtras(record) {
  const keys = extras.filter(
      key => !BASE_FIELDS.includes(key)
  );

  getEl("extraArea").hidden = !keys.length;

  getEl("extraGrid").innerHTML = keys.map(key =>
      `<label>${escapeHtml(LABELS[key] || key)}</label>
             <input
                type="text"
                data-extra="${escapeHtml(key)}"
                value="${escapeHtml(record[key] ?? "")}"
             >`
  ).join("");
 }

 function readForm() {
  const record = { ...(current() || {}) };

  BASE_FIELDS.forEach(field => {
   const element = getEl("f-" + field);

   if (
       element &&
       field !== "client_id" &&
       field !== "client_numbers" &&
       field !== "client_whatsapp" &&
       field !== "client_emails"
   ) {
    record[field] = element.value;
   }
  });

  record.client_id =
      current()?.client_id || nextId();

  const split = splitNumberEntries(readNumberEntries());

  record.client_numbers = split.numbers;
  record.client_whatsapp = split.whatsapp;
  record.client_emails = readMulti("emailsList");

  record.client_countryCodes =
      countryCode(record.client_country);

  record.client_last_modified = today();

  getEl("extraGrid")
      .querySelectorAll("[data-extra]")
      .forEach(element => {
       record[element.dataset.extra] = element.value;
      });

  return record;
 }

 // =========================================================
 // SAVE CLIENT TO SUPABASE
 // =========================================================

 async function saveRecord() {
  const record = readForm();

  if (
      !String(record.client_first_name || "").trim() &&
      !String(record.client_last_name || "").trim()
  ) {
   alert("Enter at least a first name or last name.");
   return;
  }

  if (!record.client_date_added) {
   record.client_date_added = today();
  }

  const existing = current();

  const isNew =
      !existing ||
      existing._isNew === true;

  try {
   getEl("saveBtn").disabled = true;

   getEl("footer").textContent =
       "Saving client to database...";

   const saved = await AshkroDB.saveClient(
       record,
       isNew
   );

   records = records.filter(item =>
       String(item.client_id) !==
       String(record.client_id)
   );

   records.push(saved);

   selectedId = saved.client_id;

   render();

   getEl("footer").textContent =
       `Record ${saved.client_id} saved successfully to the shared database.`;

  } catch (error) {
   console.error("Save failed:", error);

   alert(
       "Could not save the client: " +
       error.message
   );

   getEl("footer").textContent =
       "Database save failed.";

  } finally {
   getEl("saveBtn").disabled = false;
  }
 }

 // =========================================================
 // CREATE NEW CLIENT
 // =========================================================

 function newRecord() {
  const record = {};

  BASE_FIELDS.forEach(field => {
   record[field] = "";
  });

  record.client_id = nextId();
  record._isNew = true;

  record.client_type = "Buyer";
  record.client_date_added = today();
  record.client_last_modified = today();

  record.client_numbers = [];
  record.client_whatsapp = [];
  record.client_emails = [];

  extras.forEach(key => {
   if (!(key in record)) {
    record[key] = "";
   }
  });

  records.push(record);

  selectedId = record.client_id;

  page = 1;

  render();

  getEl("f-client_first_name").focus();
 }

 // =========================================================
 // DELETE CLIENT FROM SUPABASE
 // =========================================================

 async function deleteRecord() {
  const record = current();

  if (!record) return;

  // Unsaved records only need to be removed locally.
  if (record._isNew) {
   records = records.filter(item =>
       item !== record
   );

   selectedId = records[0]?.client_id ?? null;

   render();

   return;
  }

  const name = [
   record.client_first_name,
   record.client_last_name
  ]
      .filter(Boolean)
      .join(" ");

  if (!confirm(`Delete client ${name}?`)) {
   return;
  }

  try {
   getEl("deleteBtn").disabled = true;

   getEl("footer").textContent =
       "Deleting client...";

   await AshkroDB.deleteClient(record.client_id);

   deletedStack.push(record);

   records = records.filter(item =>
       String(item.client_id) !==
       String(record.client_id)
   );

   selectedId =
       records[0]?.client_id ?? null;

   render();

   getEl("footer").textContent =
       "Client deleted from the shared database.";

  } catch (error) {
   console.error("Delete failed:", error);

   alert(
       "Could not delete client: " +
       error.message
   );

  } finally {
   getEl("deleteBtn").disabled = false;
  }
 }

 // =========================================================
 // UNDO DELETE
 // =========================================================

 async function undo() {
  const record =
      deletedStack[deletedStack.length - 1];

  if (!record) return;

  try {
   const restored =
       await AshkroDB.restoreClient(record);

   deletedStack.pop();

   records.push(restored);

   selectedId = restored.client_id;

   render();

   getEl("footer").textContent =
       "Deleted client restored.";

  } catch (error) {
   console.error("Restore failed:", error);

   alert(
       "Could not restore client: " +
       error.message
   );
  }
 }

 // =========================================================
 // RECORD NAVIGATION
 // =========================================================

 function move(delta) {
  const data = visibleRecords();

  if (!data.length) return;

  let index = data.findIndex(record =>
      String(record.client_id) ===
      String(selectedId)
  );

  index = (index + delta + data.length) % data.length;

  selectedId = data[index].client_id;

  page = Math.floor(index / pageSize) + 1;

  render();
 }

 function render() {
  renderTable();
  loadForm();
 }

 // =========================================================
 // EXCEL COLUMN MATCHING
 // =========================================================

 function canonical(value) {
  return String(value ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
 }

 const ALIASES = {
  client_id: [
   "clientid",
   "id",
   "idclient",
   "contactid"
  ],

  client_first_name: [
   "clientfirstname",
   "firstname",
   "first name",
   "fname"
  ],

  client_last_name: [
   "clientlastname",
   "lastname",
   "last name",
   "surname"
  ],

  client_other_names: [
   "clientothernames",
   "othernames",
   "middlename"
  ],

  client_organization: [
   "clientorganization",
   "organization",
   "organisation",
   "company",
   "companyname",
   "organizationcompany"
  ],

  client_type: [
   "clienttype",
   "type",
   "category"
  ],

  client_date_added: [
   "clientdateadded",
   "dateadded",
   "createddate"
  ],

  client_last_modified: [
   "clientlastmodified",
   "lastmodified",
   "updateddate"
  ],

  client_address: [
   "clientaddress",
   "address"
  ],

  client_country: [
   "clientcountry",
   "country"
  ],

  client_countryCodes: [
   "clientcountrycodes",
   "countrycodes",
   "countrycode",
   "dialcode"
  ],

  client_contact_details: [
   "clientcontactdetails",
   "contactdetails",
   "preferredcontact"
  ],

  client_numbers: [
   "clientnumber",
   "clientnumbers",
   "number",
   "numbers",
   "phone",
   "phonenumber",
   "telephone",
   "mobile",
   "contactnumber"
  ],

  client_whatsapp: [
   "clientwhatsapp",
   "whatsapp",
   "whatsappnumber",
   "whatsappnumbers"
  ],

  client_emails: [
   "clientemails",
   "email",
   "emails",
   "emailaddress",
   "emailaddresses"
  ],

  client_budget: [
   "clientbudget",
   "budget"
  ],

  client_sales_data: [
   "clientsalesdata",
   "salesdata",
   "sales"
  ],

  client_financials: [
   "clientfinancials",
   "financials",
   "financial"
  ],

  client_internal_notes: [
   "clientinternalnotes",
   "internalnotes",
   "notes"
  ]
 };

 // noinspection JSUnusedLocalSymbols
 function mapHeaders(headers) {
  const mapping = {};
  const known = allSortFields();

  headers.forEach(header => {
   const normalized = canonical(header);

   let found = known.find(field =>
       canonical(field) === normalized
   );

   if (!found) {
    found = known.find(field =>
        (ALIASES[field] || []).some(alias =>
            canonical(alias) === normalized
        )
    );
   }

   if (found) {
    mapping[header] = found;
   } else {
    const extra = String(header || "").trim();

    if (extra && !extras.includes(extra)) {
     extras.push(extra);
    }

    mapping[header] = extra;
   }
  });

  return mapping;
 }

 // =========================================================
 // EXCEL IMPORT - TEMPORARILY DISABLED
 // =========================================================

 function importRows() {
  alert(
      "Excel import is temporarily disabled while Ashkro is connected " +
      "to Supabase. Your shared database has not been changed. " +
      "We will enable database-safe importing separately."
  );
 }

 // =========================================================
 // EXCEL FILE OPENING
 // =========================================================

 async function openExcel() {
  if (!window.XLSX) {
   alert(
       "The Excel reader library did not load. " +
       "Check your internet connection and reload."
   );

   return;
  }

  if (window.showOpenFilePicker) {
   try {
    const [handle] =
        await window.showOpenFilePicker({
         multiple: false,

         types: [{
          description: "Excel workbook",

          accept: {
           "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
           "application/vnd.ms-excel": [".xls"],
           "text/csv": [".csv"]
          }
         }]
        });

    workbookHandle = handle;

    const file = await handle.getFile();

    workbookName = file.name;

    await readWorkbook(
        await file.arrayBuffer()
    );

    return;

   } catch (error) {
    if (error.name === "AbortError") {
     return;
    }
   }
  }

  getEl("fileInput").click();
 }

 function readWorkbook(buffer) {
  workbook = XLSX.read(buffer, {
   type: "array",
   cellDates: false
  });

  if (!workbook.SheetNames.length) {
   alert("Workbook contains no sheets.");
   return;
  }

  const rows = XLSX.utils.sheet_to_json(
      workbook.Sheets[workbook.SheetNames[0]],
      {
       defval: "",
       raw: false
      }
  );

  importRows(rows);
 }

 function importFallback(file) {
  workbookName = file.name;

  const reader = new FileReader();

  reader.onload = event => {
   try {
    readWorkbook(event.target.result);
   } catch (error) {
    console.error(error);

    alert(
        "Could not read this workbook. " +
        "Check that it is a valid Excel or CSV file."
    );
   }
  };

  reader.readAsArrayBuffer(file);
 }

 // =========================================================
 // EXCEL EXPORT
 // =========================================================

 async function saveExcel() {
  if (!window.XLSX) {
   alert("Excel export library unavailable.");
   return;
  }

  const columns = allSortFields();

  const rows = records.map(record => {
   const output = {};

   columns.forEach(field => {
    output[field] = Array.isArray(record[field])
        ? record[field].join(" | ")
        : (record[field] ?? "");
   });

   return output;
  });

  const worksheet = XLSX.utils.json_to_sheet(
      rows,
      {
       header: columns
      }
  );

  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
      wb,
      worksheet,
      "Clients"
  );

  const bytes = XLSX.write(wb, {
   bookType: "xlsx",
   type: "array"
  });

  if (workbookHandle) {
   try {
    const writable =
        await workbookHandle.createWritable();

    await writable.write(bytes);
    await writable.close();

    setFileState(
        workbookName + " • saved",
        true
    );

    getEl("footer").textContent =
        "Changes written to the connected Excel file.";

    return;

   } catch (error) {
    console.warn(
        "Could not overwrite original workbook:",
        error
    );
   }
  }

  const blob = new Blob(
      [bytes],
      {
       type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      }
  );

  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = "Ashkro_Clients_v3.xlsx";

  anchor.click();

  URL.revokeObjectURL(url);

  getEl("footer").textContent =
      "Excel file exported from the shared database.";
 }

 // =========================================================
 // RESIZABLE WORKSPACE
 // =========================================================

 function setupResize() {
  const handle = getEl("resizeHandle");
  const main = getEl("workspace");

  let dragging = false;

  handle.addEventListener("pointerdown", event => {
   dragging = true;

   handle.classList.add("dragging");

   handle.setPointerCapture(event.pointerId);

   event.preventDefault();
  });

  handle.addEventListener("pointermove", event => {
   if (!dragging) return;

   const rect = main.getBoundingClientRect();

   const x = event.clientX - rect.left;

   const gutter = 7;

   const left = Math.max(
       260,
       Math.min(rect.width - 320 - gutter, x)
   );

   const right = rect.width - left - gutter;

   main.style.gridTemplateColumns =
       `${left}px ${gutter}px ${right}px`;
  });

  const stop = () => {
   dragging = false;
   handle.classList.remove("dragging");
  };

  handle.addEventListener("pointerup", stop);
  handle.addEventListener("pointercancel", stop);
 }

 // =========================================================
 // LOAD CLIENTS FROM SUPABASE
 // =========================================================

 async function initializeAshkro() {
  try {
   getEl("footer").textContent =
       "Loading clients from the shared database...";

   records = await AshkroDB.loadClients();

   records = records.map(normalizeRecord);

   selectedId =
       records[0]?.client_id ?? null;

   deletedStack = [];

   page = 1;

   getEl("sortField").value = sortField;

   render();

   getEl("footer").textContent =
       `${records.length} clients loaded from the shared database.`;

   getEl("mapBtn").disabled = false;

  } catch (error) {
   console.error(
       "Database loading failed:",
       error
   );

   getEl("footer").textContent =
       "Could not load clients from Supabase.";

   alert(
       "Your account is signed in, but Ashkro could not load the clients. " +
       error.message
   );
  }
 }

 // =========================================================
 // AUTHENTICATION AND LOGIN
 // =========================================================

 async function startAshkro() {
  try {
   const session = await AshkroDB.getSession();

   if (session) {
    document.body.classList.add("authenticated");

    if (!ashkroInitialized) {
     ashkroInitialized = true;

     await initializeAshkro();
    }
   } else {
    document.body.classList.remove("authenticated");
   }

  } catch (error) {
   console.error(
       "Authentication startup failed:",
       error
   );

   alert(
       "Could not check your login session: " +
       error.message
   );
  }
 }

 getEl("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const email = getEl("loginEmail").value.trim();

  const password = getEl("loginPassword").value;

  const message = getEl("loginMessage");

  const button = getEl("loginButton");

  try {
   button.disabled = true;

   message.textContent = "Signing in...";

   await AshkroDB.signIn(
       email,
       password
   );

   message.textContent = "";

   document.body.classList.add("authenticated");

   if (!ashkroInitialized) {
    ashkroInitialized = true;

    await initializeAshkro();
   }

  } catch (error) {
   console.error(
       "Login failed:",
       error
   );

   message.textContent = error.message;

  } finally {
   button.disabled = false;
  }
 });

 // =========================================================
 // EXISTING APP BUTTONS AND EVENTS
 // =========================================================

 getEl("newBtn").onclick = newRecord;

 getEl("saveBtn").onclick = saveRecord;

 getEl("deleteBtn").onclick = deleteRecord;

 getEl("undoBtn").onclick = undo;

 getEl("prevBtn").onclick = () => move(-1);

 getEl("nextBtn").onclick = () => move(1);

 getEl("search").addEventListener("input", () => {
  page = 1;
  renderTable();
 });

 getEl("sortField").onchange = event => {
  sortField = event.target.value;
  renderTable();
 };

 getEl("sortDirBtn").onclick = () => {
  sortAsc = !sortAsc;

  getEl("sortDirBtn").textContent =
      sortAsc ? "▲ Asc" : "▼ Desc";

  renderTable();
 };

 getEl("firstPg").onclick = () => {
  page = 1;
  renderTable();
 };

 getEl("prevPg").onclick = () => {
  page = Math.max(1, page - 1);
  renderTable();
 };

 getEl("nextPg").onclick = () => {
  page++;
  renderTable();
 };

 getEl("lastPg").onclick = () => {
  page =
      Math.ceil(visibleRecords().length / pageSize) || 1;

  renderTable();
 };

 getEl("addNumberBtn").onclick = () => {
  const entries = readNumberEntries(false);

  entries.push({ type: "Phone", value: "" });

  renderNumbers(entries);
 };

 getEl("addEmailBtn").onclick = () => {
  const values = readMulti("emailsList");

  values.push("");

  renderMulti(
      "emailsList",
      values,
      "email"
  );
 };

 getEl("f-client_country").addEventListener("change", () => {
  getEl("f-client_countryCodes").value =
      countryCode(getEl("f-client_country").value);
 });

 getEl("openBtn").onclick = openExcel;

 getEl("fileInput").onchange = event => {
  const file = event.target.files[0];

  if (file) {
   importFallback(file);
  }

  event.target.value = "";
 };

 getEl("exportBtn").onclick = saveExcel;

 getEl("mapBtn").onclick = () => {
  alert(
      "Column matching is automatic. Unrecognized columns " +
      "are preserved as extra columns in the Excel export."
  );
 };

 // =========================================================
 // LOGOUT
 // =========================================================

 if (getEl("logoutBtn")) {
  getEl("logoutBtn").onclick = async () => {
   try {
    await AshkroDB.signOut();

    window.location.reload();

   } catch (error) {
    alert(
        "Could not sign out: " +
        error.message
    );
   }
  };
 }

 // =========================================================
 // AUTHENTICATION STATE CHANGES
 // =========================================================

 window.ashkroSupabase.auth.onAuthStateChange(
     (event) => {
      if (event === "SIGNED_OUT") {
       window.location.reload();
      }
     }
 );

 // =========================================================
 // APPLICATION STARTUP
 // =========================================================

 initSelects();

 getEl("sortField").value = sortField;

 setupResize();

 startAshkro();

})();
