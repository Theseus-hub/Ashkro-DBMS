(() => {
"use strict";
const BASE_FIELDS = [
 "client_id","client_first_name","client_last_name","client_other_names","client_organization",
 "client_type","client_date_added","client_last_modified","client_address","client_country",
 "client_countryCodes","client_contact_details","client_numbers","client_emails",
 "client_budget","client_sales_data","client_financials","client_internal_notes"
];
const LABELS = {
 client_id:"Client ID",client_first_name:"First Name",client_last_name:"Last Name",
 client_other_names:"Other Names",client_organization:"Organization / Company",client_type:"Type",
 client_date_added:"Date Added",client_last_modified:"Last Modified",client_address:"Address",
 client_country:"Country",client_countryCodes:"Country Code",client_contact_details:"Contact Details",
 client_numbers:"Phone Number(s)",client_emails:"Email Address(es)",client_budget:"Budget",
 client_sales_data:"Sales Data",client_financials:"Financials",client_internal_notes:"Internal Notes"
};
const TYPES=["Buyer","Seller","Tenant"];
const $=id=>document.getElementById(id);
let records=[], extras=[], selectedId=null, deletedStack=[], sortField="client_id", sortAsc=true;
let page=1, pageSize=100, workbook=null, workbookHandle=null, workbookName="", pendingImport=null;
const STORAGE="ashkro-v3-working-copy";
const escapeHtml=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const today=()=>new Date().toISOString().slice(0,10);
function normalizePhone(value){ if(Array.isArray(value))return value.map(String).filter(Boolean); return String(value??"").split(/\s*\|\s*|\s*;\s*/).map(x=>x.trim()).filter(Boolean); }
function normalizeEmails(value){ if(Array.isArray(value))return value.map(String).filter(Boolean); return String(value??"").split(/\s*[,;|]\s*/).map(x=>x.trim()).filter(Boolean); }
function normalizeRecord(source={}) {
 const r={}; BASE_FIELDS.forEach(k=>r[k]=source[k]??"");
 r.client_id=Number(source.client_id)||source.client_id||"";
 r.client_numbers=normalizePhone(source.client_numbers??source.client_number??"");
 r.client_emails=normalizeEmails(source.client_emails??"");
 return {...source,...r};
}
function nextId(){return records.reduce((m,r)=>Math.max(m,Number(r.client_id)||0),0)+1}
function current(){return records.find(r=>String(r.client_id)===String(selectedId))}
function persist(){try{localStorage.setItem(STORAGE,JSON.stringify(records))}catch(e){}}
function setFileState(text,ok=false){$("fileState").textContent=text;$("fileState").classList.toggle("ok",ok)}
function allSortFields(){return [...BASE_FIELDS,...extras.filter(k=>!BASE_FIELDS.includes(k))]}
function initSelects(){
 $("f-client_type").innerHTML=TYPES.map(t=>`<option>${t}</option>`).join("");
 $("sortField").innerHTML=allSortFields().map(k=>`<option value="${escapeHtml(k)}">${escapeHtml(LABELS[k]||k)}</option>`).join("");
 const countries=window.ASHKRO_COUNTRIES||[["Ghana","+233"],["Nigeria","+234"],["United Kingdom","+44"],["United States","+1"],["Canada","+1"],["Togo","+228"],["Côte d’Ivoire","+225"],["Other",""]];
 $("f-client_country").innerHTML='<option value="">Select country…</option>'+countries.map(c=>`<option value="${escapeHtml(c[0])}" data-code="${escapeHtml(c[1])}">${escapeHtml(c[0])}</option>`).join("");
}
function visibleRecords(){
 const q=$("search").value.trim().toLowerCase();
 let data=records.filter(r=>!q||allSortFields().some(k=>{
  const value=k==="client_numbers"||k==="client_emails"?(r[k]||[]).join(" "):r[k];
  return String(value??"").toLowerCase().includes(q);
 }));
 data.sort((a,b)=>{
  const av=a[sortField],bv=b[sortField];
  const aa=Array.isArray(av)?av.join(", "):String(av??"");
  const bb=Array.isArray(bv)?bv.join(", "):String(bv??"");
  const cmp=(Number(aa)!==Number(aa)||Number(bb)!==Number(bb))?aa.localeCompare(bb,undefined,{numeric:true,sensitivity:"base"}):Number(aa)-Number(bb);
  return (sortAsc?1:-1)*cmp;
 });
 return data;
}
function renderTable(){
 const data=visibleRecords(),pages=Math.max(1,Math.ceil(data.length/pageSize));page=Math.min(page,pages);
 const start=(page-1)*pageSize, slice=data.slice(start,start+pageSize);
 const cols=["client_id","client_first_name","client_last_name","client_organization","client_type","client_country","client_numbers","client_emails"];
 $("tableHead").innerHTML=cols.map(k=>`<th>${escapeHtml(LABELS[k]||k)}</th>`).join("");
 $("tableBody").innerHTML="";
 slice.forEach(r=>{
  const tr=document.createElement("tr");if(String(r.client_id)===String(selectedId))tr.classList.add("selected");
  tr.innerHTML=cols.map(k=>{let v=r[k];if(Array.isArray(v))v=v.join(", ");if(k==="client_id")v=String(v??"");return `<td>${escapeHtml(v)}</td>`}).join("");
  tr.onclick=()=>{selectedId=r.client_id;render()};
  $("tableBody").appendChild(tr);
 });
 $("empty").hidden=!!slice.length;
 $("count").textContent=`${data.length} record${data.length===1?"":"s"} • ${records.length} total`;
 $("pageInfo").textContent=`Page ${page} of ${pages}`;
 $("firstPg").disabled=$("prevPg").disabled=page<=1;$("nextPg").disabled=$("lastPg").disabled=page>=pages;
}
function renderMulti(listId,values,type){
 const list=$(listId);list.innerHTML="";
 (values.length?values:[""]).forEach((value,i)=>{
  const row=document.createElement("div");row.className="multi-row";
  const input=document.createElement("input");input.type=type==="email"?"email":"tel";input.value=value;
  input.placeholder=type==="email"?"name@example.com":"Phone number";input.dataset.multi=type;
  const remove=document.createElement("button");remove.type="button";remove.className="remove-item";remove.title="Remove this entry";remove.textContent="×";
  remove.onclick=()=>{const vals=readMulti(listId);vals.splice(i,1);renderMulti(listId,vals,type)};
  row.append(input,remove);list.appendChild(row);
 });
}
function readMulti(listId){return [...$(listId).querySelectorAll("input")].map(x=>x.value.trim()).filter(Boolean)}
function loadForm(){
 const r=current();$("formArea").hidden=!r;if(!r){$("detailTitle").textContent="Client Details";$("recordBadge").textContent="";return}
 BASE_FIELDS.forEach(k=>{
  const el=$("f-"+k);if(!el)return;
  if(k==="client_numbers"||k==="client_emails")return;
  el.value=r[k]??"";
 });
 renderMulti("numbersList",r.client_numbers||[],"tel");renderMulti("emailsList",r.client_emails||[],"email");
 $("detailTitle").textContent=[r.client_first_name,r.client_last_name,r.client_other_names].filter(Boolean).join(" ")||"Client Details";
 $("recordBadge").textContent=r.client_type||"Client";
 $("f-client_countryCodes").value=countryCode(r.client_country);
 renderExtras(r);
}
function countryCode(country){
 const option=[...$("f-client_country").options].find(o=>o.value===country);
 return option?.dataset.code||"";
}
function renderExtras(r){
 const keys=extras.filter(k=>!BASE_FIELDS.includes(k));$("extraArea").hidden=!keys.length;
 $("extraGrid").innerHTML=keys.map(k=>`<label>${escapeHtml(LABELS[k]||k)}</label><input type="text" data-extra="${escapeHtml(k)}" value="${escapeHtml(r[k]??"")}">`).join("");
}
function readForm(){
 const r={...(current()||{})};
 BASE_FIELDS.forEach(k=>{const el=$("f-"+k);if(el&&k!=="client_id"&&k!=="client_numbers"&&k!=="client_emails")r[k]=el.value});
 r.client_id=current()?.client_id||nextId();
 r.client_numbers=readMulti("numbersList");r.client_emails=readMulti("emailsList");
 r.client_countryCodes=countryCode(r.client_country);
 r.client_last_modified=today();
 $("extraGrid").querySelectorAll("[data-extra]").forEach(el=>r[el.dataset.extra]=el.value);
 return r;
}
function saveRecord(){
 const r=readForm();if(!String(r.client_first_name||"").trim()&&!String(r.client_last_name||"").trim()){alert("Enter at least a first name or last name.");return}
 if(!r.client_date_added)r.client_date_added=today();
 const i=records.findIndex(x=>String(x.client_id)===String(r.client_id));if(i>=0)records[i]=r;else records.push(r);
 selectedId=r.client_id;persist();render();$("footer").textContent="Record saved to this browser working copy. Click Save to Excel to write/export the workbook.";
}
function newRecord(){
 const r={};BASE_FIELDS.forEach(k=>r[k]="");
 r.client_id=nextId();r.client_type="Buyer";r.client_date_added=today();r.client_last_modified=today();
 r.client_numbers=[];r.client_emails=[];extras.forEach(k=>{if(!(k in r))r[k]=""});
 records.push(r);selectedId=r.client_id;page=1;persist();render();$("f-client_first_name").focus();
}
function deleteRecord(){
 const r=current();if(!r)return;if(!confirm(`Delete client ${[r.client_first_name,r.client_last_name].filter(Boolean).join(" ")}?`))return;
 deletedStack.push(r);records=records.filter(x=>String(x.client_id)!==String(r.client_id));selectedId=records[0]?.client_id??null;persist();render();
}
function undo(){const r=deletedStack.pop();if(!r)return;records.push(r);selectedId=r.client_id;persist();render()}
function move(delta){const data=visibleRecords();if(!data.length)return;let i=data.findIndex(r=>String(r.client_id)===String(selectedId));i=(i+delta+data.length)%data.length;selectedId=data[i].client_id;page=Math.floor(i/pageSize)+1;render()}
function render(){renderTable();loadForm()}
function setInitialSamples(){
 records=[
 {client_id:1,client_first_name:"Kwame",client_last_name:"Mensah",client_other_names:"",client_organization:"",client_type:"Buyer",client_date_added:"2026-10-01",client_last_modified:"2026-10-01",client_address:"12 Independence Ave, Accra",client_country:"Ghana",client_countryCodes:"+233",client_contact_details:"Mobile",client_numbers:["0244-333-333","+233 24 555 0000"],client_emails:["kwame@example.com","kwame.work@example.com"],client_budget:"850000",client_sales_data:"Interested in residential property",client_financials:"Budget approved",client_internal_notes:"Priority client"},
 {client_id:2,client_first_name:"Ama",client_last_name:"Owusu",client_other_names:"",client_organization:"",client_type:"Tenant",client_date_added:"2026-10-03",client_last_modified:"2026-10-03",client_address:"East Legon, Accra",client_country:"Ghana",client_countryCodes:"+233",client_contact_details:"Mobile / WhatsApp",client_numbers:["0551-555-555"],client_emails:["ama@example.com"],client_budget:"12000",client_sales_data:"Looking for 2-3 bedroom apartment",client_financials:"Monthly rent target",client_internal_notes:"Prefers East Legon"},
 {client_id:3,client_first_name:"Daniel",client_last_name:"Boateng",client_other_names:"",client_organization:"PrimeBuild Ltd.",client_type:"Seller",client_date_added:"2026-10-05",client_last_modified:"2026-10-05",client_address:"Spintex Road, Accra",client_country:"Ghana",client_countryCodes:"+233",client_contact_details:"Mobile",client_numbers:["0200-111-222"],client_emails:["daniel@example.com"],client_budget:"1500000",client_sales_data:"Property listing submitted",client_financials:"Awaiting valuation",client_internal_notes:"Needs valuation report"}
 ].map(normalizeRecord);
 selectedId=records[0].client_id;
}
function canonical(s){return String(s??"").toLowerCase().replace(/[^a-z0-9]/g,"")}
const ALIASES={
 client_id:["clientid","id","idclient","contactid"],
 client_first_name:["clientfirstname","firstname","first name","fname"],
 client_last_name:["clientlastname","lastname","last name","surname"],
 client_other_names:["clientothernames","othernames","middlename"],
 client_organization:["clientorganization","organization","organisation","company","companyname","organizationcompany"],
 client_type:["clienttype","type","category"],
 client_date_added:["clientdateadded","dateadded","createddate"],
 client_last_modified:["clientlastmodified","lastmodified","updateddate"],
 client_address:["clientaddress","address"],
 client_country:["clientcountry","country"],
 client_countryCodes:["clientcountrycodes","countrycodes","countrycode","dialcode"],
 client_contact_details:["clientcontactdetails","contactdetails","preferredcontact"],
 client_numbers:["clientnumber","clientnumbers","number","numbers","phone","phonenumber","telephone","mobile","contactnumber"],
 client_emails:["clientemails","email","emails","emailaddress","emailaddresses"],
 client_budget:["clientbudget","budget"],
 client_sales_data:["clientsalesdata","salesdata","sales"],
 client_financials:["clientfinancials","financials","financial"],
 client_internal_notes:["clientinternalnotes","internalnotes","notes"]
};
function mapHeaders(headers){
 const mapping={};const known=allSortFields();
 headers.forEach(h=>{
  const c=canonical(h);let found=known.find(k=>canonical(k)===c);
  if(!found)found=known.find(k=>(ALIASES[k]||[]).some(a=>canonical(a)===c));
  if(found)mapping[h]=found;
  else {const extra=String(h||"").trim();if(extra&&!extras.includes(extra))extras.push(extra);mapping[h]=extra}
 });return mapping;
}
function importRows(rows){
 if(!rows.length){alert("No records were found in that sheet.");return}
 const headers=Object.keys(rows[0]);const mapping=mapHeaders(headers);
 const incoming=rows.map(row=>{
  const r={};headers.forEach(h=>{const key=mapping[h];if(key)r[key]=row[h]??""});
  if(r.client_numbers===undefined&&r.client_number!==undefined)r.client_numbers=r.client_number;
  return normalizeRecord(r);
 }).filter(r=>r.client_id!==""||r.client_first_name||r.client_last_name);
 const seen=new Set();
 records=incoming.map(r=>{
  if(!r.client_id||seen.has(String(r.client_id)))r.client_id=nextId()+seen.size;
  seen.add(String(r.client_id));return r;
 });
 selectedId=records[0]?.client_id??null;deletedStack=[];page=1;persist();initSelects();render();
 $("mapBtn").disabled=false;
 $("footer").textContent=`Loaded ${records.length} client records from ${workbookName||"the selected sheet"}.`;
 setFileState(workbookName||"Workbook loaded",true);
}
async function openExcel(){
 if(!window.XLSX){alert("The Excel reader library did not load. Check your internet connection and reload.");return}
 if(window.showOpenFilePicker){
  try{
   const [handle]=await window.showOpenFilePicker({multiple:false,types:[{description:"Excel workbook",accept:{"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":[".xlsx"],"application/vnd.ms-excel":[".xls"],"text/csv":[".csv"]}}]});
   workbookHandle=handle;const file=await handle.getFile();workbookName=file.name;await readWorkbook(await file.arrayBuffer());return;
  }catch(e){if(e.name==="AbortError")return}
 }
 $("fileInput").click();
}
function readWorkbook(buffer){
 workbook=XLSX.read(buffer,{type:"array",cellDates:false});
 if(!workbook.SheetNames.length){alert("Workbook contains no sheets.");return}
 const rows=XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]],{defval:"",raw:false});
 importRows(rows);
}
function importFallback(file){
 workbookName=file.name;const reader=new FileReader();reader.onload=e=>{try{readWorkbook(e.target.result)}catch(err){alert("Could not read this workbook. Check that it is a valid Excel or CSV file.")}};reader.readAsArrayBuffer(file);
}
async function saveExcel(){
 if(!window.XLSX){alert("Excel export library unavailable.");return}
 const cols=allSortFields();
 const rows=records.map(r=>{const out={};cols.forEach(k=>out[k]=Array.isArray(r[k])?r[k].join(" | "):(r[k]??""));return out});
 const ws=XLSX.utils.json_to_sheet(rows,{header:cols});
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Clients");
 const bytes=XLSX.write(wb,{bookType:"xlsx",type:"array"});
 if(workbookHandle&&window.showSaveFilePicker===undefined){
  try{const writable=await workbookHandle.createWritable();await writable.write(bytes);await writable.close();setFileState(workbookName+" • saved",true);$("footer").textContent="Changes written to the connected Excel file.";return}catch(e){}
 }
 if(workbookHandle){
  try{const writable=await workbookHandle.createWritable();await writable.write(bytes);await writable.close();setFileState(workbookName+" • saved",true);$("footer").textContent="Changes written to the connected Excel file.";return}catch(e){/* browser permission may require a new save-as */}
 }
 const blob=new Blob([bytes],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="Ashkro_Clients_v3.xlsx";a.click();URL.revokeObjectURL(url);
 $("footer").textContent="Excel file exported. Replace your previous workbook with the downloaded file if you want it to become the new source.";
}
function setupResize(){
 const handle=$("resizeHandle"),main=$("workspace");let dragging=false;
 handle.addEventListener("pointerdown",e=>{dragging=true;handle.classList.add("dragging");handle.setPointerCapture(e.pointerId);e.preventDefault()});
 handle.addEventListener("pointermove",e=>{
  if(!dragging)return;const rect=main.getBoundingClientRect();const x=e.clientX-rect.left;const gutter=7;
  const left=Math.max(260,Math.min(rect.width-320-gutter,x));
  const right=rect.width-left-gutter;main.style.gridTemplateColumns=`${left}px ${gutter}px ${right}px`;
 });
 const stop=()=>{dragging=false;handle.classList.remove("dragging")};
 handle.addEventListener("pointerup",stop);handle.addEventListener("pointercancel",stop);
}
$("newBtn").onclick=newRecord;$("saveBtn").onclick=saveRecord;$("deleteBtn").onclick=deleteRecord;$("undoBtn").onclick=undo;
$("prevBtn").onclick=()=>move(-1);$("nextBtn").onclick=()=>move(1);
$("search").addEventListener("input",()=>{page=1;renderTable()});
$("sortField").onchange=e=>{sortField=e.target.value;renderTable()};
$("sortDirBtn").onclick=()=>{sortAsc=!sortAsc;$("sortDirBtn").textContent=sortAsc?"▲ Asc":"▼ Desc";renderTable()};
$("firstPg").onclick=()=>{page=1;renderTable()};$("prevPg").onclick=()=>{page=Math.max(1,page-1);renderTable()};
$("nextPg").onclick=()=>{page++;renderTable()};$("lastPg").onclick=()=>{page=Math.ceil(visibleRecords().length/pageSize)||1;renderTable()};
$("addNumberBtn").onclick=()=>{const v=readMulti("numbersList");v.push("");renderMulti("numbersList",v,"tel")};
$("addEmailBtn").onclick=()=>{const v=readMulti("emailsList");v.push("");renderMulti("emailsList",v,"email")};
$("f-client_country").addEventListener("change",()=>{$("f-client_countryCodes").value=countryCode($("f-client_country").value)});
$("openBtn").onclick=openExcel;$("fileInput").onchange=e=>{const file=e.target.files[0];if(file)importFallback(file);e.target.value=""};
$("exportBtn").onclick=saveExcel;
$("mapBtn").onclick=()=>alert("Column matching is automatic in v3. Unrecognized columns are preserved in the extra columns section and exported again.");
initSelects();
try{
 const stored=JSON.parse(localStorage.getItem(STORAGE)||"null");
 if(Array.isArray(stored)&&stored.length){records=stored.map(normalizeRecord);selectedId=records[0]?.client_id??null}
 else setInitialSamples();
}catch(e){setInitialSamples()}
$("sortField").value=sortField;setupResize();render();
})();