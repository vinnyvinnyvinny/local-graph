import { KEY_FORM } from './key.js';

/** The page for trying the service in a browser. */
export const PAGE = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Local Graph Service</title>
<style>
:root {
  --primary: #4f46e5;
  --primary-dark: #4338ca;
  --success: #10b981;
  --warning: #f59e0b;
  --danger: #ef4444;
  --bg: #0f172a;
  --surface: #1e293b;
  --surface-2: #334155;
  --border: #334155;
  --text: #f1f5f9;
  --text-muted: #94a3b8;
  --radius: 10px;
  --shadow: 0 4px 6px -1px rgba(0,0,0,.3);
}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:var(--bg);color:var(--text);min-height:100vh;padding:28px 20px}
.wrap{max-width:700px;margin:0 auto}
header{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}
header>div{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--text-muted)}
h1{font-size:18px;font-weight:700;letter-spacing:-.3px;color:var(--text)}
.dot{width:9px;height:9px;border-radius:50%;background:var(--surface-2);flex-shrink:0}
.dot.ok{background:var(--success)}.dot.warn{background:var(--warning)}.dot.err{background:var(--danger)}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:20px;margin-bottom:14px;box-shadow:var(--shadow)}
h2,label{display:block;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--text-muted)}
h2{margin-bottom:14px}
label{margin-bottom:4px;letter-spacing:.05em}
.row{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap}
.row>.grow{flex:1;min-width:150px}
.gap{margin-top:12px}
.muted{font-size:13px;color:var(--text-muted);line-height:1.5}
.error{font-size:13px;color:var(--danger)}
.btn{display:inline-flex;align-items:center;justify-content:center;padding:9px 18px;border:1px solid transparent;border-radius:7px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;background:var(--primary);color:#fff;text-decoration:none}
.btn:hover:not(:disabled){background:var(--primary-dark)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn.quiet{padding:5px 12px;font-size:12px;border-radius:6px;background:transparent;border-color:var(--border);color:var(--text-muted)}
.btn.quiet:hover:not(:disabled){background:var(--surface-2);color:var(--text)}
.full{width:100%}
textarea,input,select{width:100%;background:var(--surface-2);border:1px solid var(--border);border-radius:7px;color:var(--text);font:inherit;font-size:14px;padding:9px 12px}
:focus-visible{outline:2px solid var(--primary);outline-offset:1px}
textarea::placeholder,input::placeholder{color:var(--text-muted)}
.hit{padding:12px 0;border-top:1px solid var(--border)}
.hit-head{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:13px;font-weight:600}
.hit-head span:first-child{overflow-wrap:anywhere}
nav{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:14px}
nav button{flex:1;padding:9px 6px;border:1px solid var(--border);border-radius:7px;background:transparent;color:var(--text-muted);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
nav button[aria-selected=true]{background:var(--surface-2);color:var(--text)}
textarea{resize:vertical;min-height:64px;line-height:1.5}
textarea.code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;min-height:140px}
.check{display:flex;align-items:center;gap:8px;margin:0;font-size:13px;font-weight:400;text-transform:none;letter-spacing:0}
.check input{width:auto}
details{margin-top:12px}
summary{cursor:pointer;font-size:13px;color:var(--text-muted)}
.route{margin-top:6px;padding-left:12px;border-left:2px solid var(--border)}
.route div{font-size:13px;line-height:1.6;overflow-wrap:anywhere}
.route .from{display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:var(--text-muted)}
.tiny{padding:1px 8px;border:1px solid var(--border);border-radius:5px;background:transparent;color:var(--text-muted);font:inherit;font-size:11px;cursor:pointer}
.tiny:hover:not(:disabled){background:var(--surface-2);color:var(--text)}
.tiny:disabled{opacity:.4;cursor:not-allowed}
.actions{display:flex;gap:6px;flex-shrink:0}
.follow{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;align-items:center;font-size:13px;margin-top:4px;overflow-wrap:anywhere}
.tag{font-size:12px;font-weight:600;color:var(--warning)}
.map{position:relative;margin-top:12px}
.map canvas{display:block;width:100%;height:480px;border:1px solid var(--border);border-radius:7px;cursor:grab;touch-action:none}
.legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--text-muted);margin-top:8px}
.legend i{display:inline-block;width:14px;height:3px;margin-right:6px;vertical-align:middle}
[hidden],.read-only .write,.read-only-here .here{display:none!important}
</style>
</head>
<body>${KEY_FORM}
<div class="wrap">
  <header>
    <div><div class="dot" id="dot"></div><h1>Local Graph Service</h1></div>
    <div><span id="status" role="status">Connecting…</span><span id="version"></span></div>
  </header>

  <section class="card">
    <h2>Collection</h2>
    <div class="row">
      <div class="grow" id="chooser" hidden><label for="collection">Name</label><select id="collection"></select></div>
      <button class="btn quiet write" id="newCollection">New…</button>
      <button class="btn quiet write" id="importOpen">Import…</button>
      <a class="btn quiet" id="export" download hidden>Export</a>
      <button class="btn quiet write here" id="deleteCollection" hidden>Delete…</button>
    </div>
    <p class="muted gap" id="counts"></p>
    <form id="importForm" class="gap write" hidden>
      <div class="row">
        <div class="grow"><label for="file">Exported file</label><input type="file" id="file" accept=".jsonl"></div>
        <div class="grow"><label for="importName">Import as</label><input id="importName" autocomplete="off" spellcheck="false"></div>
        <div class="grow"><label for="importMode">If it already exists</label><select id="importMode"><option value="">Stop</option><option value="merge">Add the file to it</option><option value="replace">Replace everything in it</option></select></div>
        <button class="btn">Import</button>
      </div>
    </form>
    <p class="gap" id="collectionResult" role="status"></p>
  </section>

  <nav role="tablist" aria-label="Sections">
    <button role="tab" data-tab="ask" aria-controls="ask" aria-selected="true">Ask</button>
    <button role="tab" data-tab="map" aria-controls="map" aria-selected="false">Map</button>
    <button role="tab" data-tab="links" aria-controls="links" aria-selected="false">Links</button>
    <button role="tab" data-tab="things" aria-controls="things" aria-selected="false">Things</button>
    <button role="tab" data-tab="types" aria-controls="types" aria-selected="false">Types</button>
    <button role="tab" data-tab="sources" aria-controls="sources" aria-selected="false">Sources</button>
  </nav>

  <div id="ask" role="tabpanel">
    <section class="card">
      <h2>Ask</h2>
      <form id="askForm">
        <label for="question">Question</label>
        <select id="question">
          <option value="connected">What is connected to this?</option>
          <option value="route">How are these two connected?</option>
          <option value="shared">What do these have in common?</option>
        </select>
        <div class="row gap">
          <div class="grow" id="firstBox"><label for="first">Name or id</label><input id="first" autocomplete="off" spellcheck="false"></div>
          <div class="grow" id="secondBox" hidden><label for="second">And</label><input id="second" autocomplete="off" spellcheck="false"></div>
          <div class="grow" id="manyBox" hidden><label for="many">Names or ids, one on each line (2 to 20)</label><textarea id="many" rows="3" spellcheck="false"></textarea></div>
          <div id="stepsBox"><label for="steps" id="stepsLabel">Steps</label><select id="steps"><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option><option>6</option></select></div>
          <button class="btn" id="askButton">Ask</button>
        </div>
        <details id="options">
          <summary>More options</summary>
          <div class="gap"><label>Which links to follow</label>
            <p class="muted">Follows every type, both ways, unless you choose some here. Then it follows only those.</p>
            <div class="follow" id="follow"></div></div>
          <div class="gap" id="filterBox"><label for="askFilter">Only return things with these labels, one on each line</label><textarea id="askFilter" rows="2" placeholder="kind: machine" spellcheck="false"></textarea></div>
          <div class="gap" id="avoidBox"><label for="avoid">Don't pass through these names or ids, one on each line</label><textarea id="avoid" rows="2" spellcheck="false"></textarea></div>
          <div class="row gap">
            <div id="limitBox"><label for="limit">Most results</label><input id="limit" type="number" min="1" max="10000" value="200"></div>
            <label class="check"><input type="checkbox" id="anyDate"> Include links that have ended or not started</label>
          </div>
        </details>
      </form>
      <div class="gap" id="results" aria-live="polite"></div>
    </section>
  </div>

  <div id="map" role="tabpanel" hidden>
    <section class="card">
      <h2>Map of links</h2>
      <form id="mapForm" class="row">
        <div class="grow"><label for="centre">Around this name or id (empty for everything)</label><input id="centre" autocomplete="off" spellcheck="false"></div>
        <div><label for="reach">Steps</label><select id="reach"><option>1</option><option selected>2</option><option>3</option></select></div>
        <button class="btn">Show</button>
      </form>
      <div class="gap" id="mapAbout" role="status"></div>
      <div id="mapBody" hidden>
        <div class="legend" id="legend"></div>
        <div class="map"><canvas id="canvas" role="img" aria-label="Map of things and the links between them. The Links tab has the same links as a list."></canvas></div>
        <p class="muted gap">Click a thing to pick it out. Scroll to zoom, and drag to move. <button type="button" class="tiny" id="mapReset">Reset view</button></p>
        <div id="picked"></div>
      </div>
    </section>
  </div>

  <div id="links" role="tabpanel" hidden>
    <section class="card">
      <h2>Stored links</h2>
      <form id="listForm">
        <div class="row">
          <div class="grow"><label for="linkMatch">Part of a name or id</label><input id="linkMatch" autocomplete="off" spellcheck="false"></div>
          <button class="btn">Show</button>
        </div>
        <div class="row gap">
          <div class="grow"><label for="linkType">Type</label><select id="linkType"></select></div>
          <div class="grow"><label for="linkFrom">Source</label><select id="linkFrom"></select></div>
          <div class="grow"><label for="linkState">Dates</label><select id="linkState"><option value="">Any</option><option value="current">Current</option><option value="ended">Ended</option><option value="not_started">Not started</option></select></div>
        </div>
      </form>
      <p class="muted gap" id="linkCount" role="status"></p>
      <div class="gap" id="linkList"></div>
      <button class="btn quiet full gap" id="moreLinks" hidden>Show more</button>
    </section>
    <section class="card write here">
      <h2>Add or change a link</h2>
      <form id="linkForm">
        <div class="row">
          <div class="grow"><label for="from">From (id)</label><input id="from" placeholder="pump-P9" autocomplete="off" spellcheck="false"></div>
          <div class="grow"><label for="type">Type</label><input id="type" placeholder="fits" autocomplete="off" list="typeNames"></div>
          <div class="grow"><label for="to">To (id)</label><input id="to" placeholder="dishwasher-X200" autocomplete="off" spellcheck="false"></div>
        </div>
        <div class="row gap">
          <div class="grow"><label for="reads">Reads</label><select id="reads"><option value="">From one to the other</option><option value="both">The same both ways</option></select></div>
          <div class="grow"><label for="linkSource">Source</label><input id="linkSource" value="browser" autocomplete="off" list="sourceNames"></div>
        </div>
        <div class="row gap">
          <div class="grow"><label for="since">Since (optional)</label><input id="since" type="date"></div>
          <div class="grow"><label for="until">Until (optional)</label><input id="until" type="date"></div>
          <div class="grow"><label for="note">Note (optional)</label><input id="note" maxlength="2000" autocomplete="off"></div>
        </div>
        <p class="muted gap">If the source already has this link, its dates and note are replaced. To change or remove one, find it above.</p>
        <button class="btn full gap">Save link</button>
      </form>
      <p class="gap" id="linkResult" role="status"></p>
    </section>
    <section class="card write here">
      <h2>Add many links</h2>
      <form id="bulkForm">
        <div class="row">
          <div class="grow"><label for="bulkSource">Source</label><input id="bulkSource" autocomplete="off" list="sourceNames"></div>
          <div class="grow"><label for="bulkMode">What to do</label><select id="bulkMode"><option value="add">Add these to the source</option><option value="replace">Make the source exactly these</option><option value="remove">Remove these from the source</option></select></div>
        </div>
        <div class="gap"><label for="bulk">Links, as a JSON list</label><textarea id="bulk" class="code" spellcheck="false" placeholder='[ { "from": "pump-P9", "type": "fits", "to": "dishwasher-X200" } ]'></textarea></div>
        <div class="row gap">
          <label class="check" id="bulkNewBox"><input type="checkbox" id="bulkNew"> Add types that aren't on the list</label>
          <label class="check" id="bulkEmptyBox" hidden><input type="checkbox" id="bulkEmpty"> Allow an empty list</label>
        </div>
        <button class="btn full gap">Save</button>
      </form>
      <p class="gap" id="bulkResult" role="status"></p>
    </section>
  </div>

  <div id="things" role="tabpanel" hidden>
    <section class="card">
      <h2>Stored things</h2>
      <form id="findForm">
        <div class="row">
          <div class="grow"><label for="findName">Part of a name or id</label><input id="findName" autocomplete="off" spellcheck="false"></div>
          <div class="grow"><label for="findFilter">Labels, one on each line</label><textarea id="findFilter" rows="2" placeholder="kind: machine" spellcheck="false"></textarea></div>
          <div><label for="findLinked">Show</label><select id="findLinked"><option value="">All</option><option value="yes">With links</option><option value="no">Without links</option></select></div>
          <button class="btn">Show</button>
        </div>
      </form>
      <p class="muted gap" id="thingCount" role="status"></p>
      <div class="gap" id="found"></div>
      <button class="btn quiet full gap" id="moreThings" hidden>Show more</button>
    </section>
    <section class="card write here">
      <h2>Add or change a thing</h2>
      <form id="thingForm">
        <div class="row">
          <div class="grow"><label for="thingId">Id</label><input id="thingId" autocomplete="off" spellcheck="false"></div>
          <div class="grow"><label for="thingName">Name</label><input id="thingName" autocomplete="off"></div>
        </div>
        <div class="row gap">
          <div class="grow"><label for="thingOthers">Other names, one on each line</label><textarea id="thingOthers" rows="3"></textarea></div>
          <div class="grow"><label for="thingLabels">Labels, one on each line</label><textarea id="thingLabels" rows="3" placeholder="kind: machine" spellcheck="false"></textarea></div>
        </div>
        <p class="muted gap">Only the id is needed. Saving replaces the thing's names and labels with these. In labels, 5 is a number, "5" is text, and ["a", "b"] is a list.</p>
        <button class="btn full gap">Save thing</button>
      </form>
      <p class="gap" id="thingResult" role="status"></p>
    </section>
  </div>

  <div id="types" role="tabpanel" hidden>
    <section class="card">
      <h2>Types of link allowed</h2>
      <div id="typeList"></div>
      <p class="gap" id="typeResult" role="status"></p>
    </section>
    <section class="card write here">
      <h2>Add or describe a type</h2>
      <form id="typeForm">
        <div class="row">
          <div class="grow"><label for="typeName">Type</label><input id="typeName" placeholder="fits" autocomplete="off"></div>
          <div class="grow"><label for="typeAbout">Description (optional)</label><input id="typeAbout" maxlength="2000" placeholder="A part works in a machine" autocomplete="off"></div>
          <button class="btn">Save type</button>
        </div>
      </form>
    </section>
    <section class="card write here">
      <h2>Merge two types</h2>
      <form id="mergeForm">
        <div class="row">
          <div class="grow"><label for="mergeFrom">Change every</label><select id="mergeFrom"></select></div>
          <div class="grow"><label for="mergeInto">Into</label><select id="mergeInto"></select></div>
          <div class="grow"><label for="mergeKeep">If a link is under both, and they differ</label><select id="mergeKeep"><option value="">Stop, and change nothing</option><option value="into">Keep the second one's dates and note</option><option value="from">Keep the first one's dates and note</option></select></div>
          <button class="btn">Merge</button>
        </div>
      </form>
    </section>
  </div>

  <div id="sources" role="tabpanel" hidden>
    <section class="card">
      <h2>Sources</h2>
      <p class="muted">Every link belongs to a source, such as a file or another system.</p>
      <div class="gap" id="sourceList"></div>
      <p class="gap" id="sourceResult" role="status"></p>
    </section>
  </div>
  <datalist id="typeNames"></datalist><datalist id="sourceNames"></datalist>
</div>

<script>
const $ = id => document.getElementById(id);
const part = encodeURIComponent;
const at = name => '/collections/' + part(name);
/** Whether the key can change a collection. An app's key may only change some of them. */
let access = {};
const canChange = name => !access.collections ? access.access !== 'read_only'
  : access.collections.some(each => each.access === 'read_write' && (each.name.endsWith('*') ? name.startsWith(each.name.slice(0, -1)) : each.name === name));
const lines = text => [...new Set(text.split('\n').map(line => line.trim()).filter(Boolean))];
// The collection being looked at. A new one isn't saved until something is added to it.
let current = '';
let known = [];
let about = null;

async function call(method, url, body) {
  const response = await fetch(url, { method, body, headers: typeof body === 'string' ? { 'content-type': 'application/json' } : {} });
  const answer = response.status === 204 ? null : await response.json();
  if (!response.ok) throw Object.assign(new Error(answer.error || 'The service answered ' + response.status), { answer, status: response.status });
  return answer;
}
const send = (method, path, body) => call(method, at(current) + path, body && JSON.stringify(body));

// Everything stored or typed is shown with textContent, so it can never run as code.
function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
function button(text, about, action, className = 'tiny') {
  const element = make('button', className, text);
  element.type = 'button';
  element.setAttribute('aria-label', about);
  element.onclick = action;
  return element;
}
/** A button that changes something, which a read-only key hides. */
const change = (text, about, action) => button(text, about, action, 'tiny write here');
function say(id, message, isError) {
  $(id).className = 'gap ' + (isError ? 'error' : 'muted');
  $(id).textContent = message;
}
const count = (n, word) => n.toLocaleString() + ' ' + word + (n === 1 ? '' : 's');

/** Runs a form or button, with its buttons off meanwhile, and shows what goes wrong. */
async function run(id, form, work) {
  const buttons = form ? [...form.querySelectorAll('button')] : [];
  for (const each of buttons) each.disabled = true;
  try {
    const message = await work();
    if (message !== undefined) say(id, message);
  } catch (err) {
    say(id, err.message, true);
  } finally {
    for (const each of buttons) each.disabled = false;
  }
}
const submit = (id, result, work) => { $(id).onsubmit = event => { event.preventDefault(); run(result, $(id), work); }; };
function need(...ids) {
  for (const id of ids) {
    if ($(id).value.trim()) continue;
    $(id).focus();
    throw new Error('Fill in ' + ($(id).labels[0]?.textContent || id) + '.');
  }
}

// ── Labels, as "name: value" on each line ──────────────────────────────────

const plain = text => { try { JSON.parse(text); return false; } catch { return text !== '' && text === text.trim() && !/[\n"[{]/.test(text[0] + (text.includes('\n') ? '\n' : '')); } };
function writeLabels(labels) {
  const text = value => typeof value === 'string' && plain(value) ? value : JSON.stringify(value);
  return Object.entries(labels || {}).map(([name, value]) => (plain(name) && !name.includes(':') ? name : JSON.stringify(name)) + ': ' + text(value)).join('\n');
}
function readLabels(text) {
  const labels = [];
  for (const line of text.split('\n').map(each => each.trim()).filter(Boolean)) {
    const match = /^("(?:[^"\\]|\\.)*"|[^":][^:]*):(.*)$/.exec(line);
    if (!match) throw new Error('Write each label as "name: value", not "' + line + '"');
    const name = match[1][0] === '"' ? JSON.parse(match[1]) : match[1].trim();
    let value = match[2].trim();
    if (value === '') throw new Error('The label "' + name + '" has no value');
    try { value = JSON.parse(value); } catch { if (/^["[{]/.test(value)) throw new Error('The value of "' + name + '" is not valid JSON'); }
    if (labels.some(([other]) => other === name)) throw new Error('The label "' + name + '" is there twice');
    labels.push([name, value]);
  }
  return Object.fromEntries(labels);
}
// ── end of labels ──────────────────────────────────────────────────────────

// ── Collections ────────────────────────────────────────────────────────────

/** "keep" leaves the open tab's list as it is, for when it says what was just done. */
async function refresh(choose, keep) {
  try {
    const [health, list, allowed] = await Promise.all([call('GET', '/health'), call('GET', '/collections'), call('GET', '/access')]);
    $('version').textContent = 'v' + health.version;
    $('dot').className = 'dot ok';
    // A read-only key can't use anything marked "write", so that is hidden. "here" is for changes to the chosen collection.
    access = allowed;
    document.body.classList.toggle('read-only', access.access === 'read_only');
    known = list.collections.map(each => each.name);
  } catch (err) {
    $('dot').className = 'dot err';
    $('status').textContent = !$('keyForm').hidden ? 'Locked' : err.status === 503 ? 'Database problem' : 'Offline';
    return;
  }
  if (choose !== undefined) current = choose;
  if (!current) current = known[0] || '';
  const name = current;
  const readOnly = access.access === 'read_only' || Boolean(name) && !canChange(name);
  document.body.classList.toggle('read-only-here', readOnly);
  $('status').textContent = readOnly ? 'Read only' : 'Ready';
  const names = known.includes(name) || !name ? known : [...known, name];
  $('collection').replaceChildren(...names.map(each => new Option(known.includes(each) ? each : each + ' (new)', each)));
  $('collection').value = name;
  $('chooser').hidden = !name;
  $('export').hidden = $('deleteCollection').hidden = !known.includes(name);
  $('export').href = at(name) + '/export';
  const answer = known.includes(name) ? await call('GET', at(name)).catch(() => null) : null;
  if (name !== current) return;
  about = answer || { things: 0, links: 0, unlinked: 0, types: [], sources: [] };
  $('counts').textContent = !name ? 'Nothing stored yet.' + (document.body.classList.contains('read-only') ? '' : ' Make a new collection, or import an exported file.')
    : !answer ? 'This is empty. It is saved when you add something to it.'
    : count(about.things, 'thing') + ' and ' + count(about.links, 'link') + (about.unlinked ? ', with ' + count(about.unlinked, 'thing') + ' not linked to anything' : '') + '.';
  showTypes();
  showSources();
  if (!keep) reload();
}

/** Asks for a collection if there isn't one yet. */
function needCollection() {
  if (!current) throw new Error('Make a new collection first, at the top.');
}
function clearAnswers() {
  $('results').replaceChildren();
  $('centre').value = '';
  for (const id of ['linkResult', 'bulkResult', 'thingResult', 'typeResult', 'sourceResult', 'collectionResult']) $(id).textContent = '';
}
$('collection').onchange = () => { clearAnswers(); refresh($('collection').value); };
$('newCollection').onclick = () => {
  const name = prompt('Name for the new collection. Letters, numbers, dots, dashes and underscores:');
  if (!name) return;
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(name.trim())) return say('collectionResult', 'A name can have up to 100 letters, numbers, dots, dashes and underscores, and starts with a letter or number.', true);
  if (!canChange(name.trim())) return say('collectionResult', "Your API key can't change a collection with that name.", true);
  clearAnswers();
  refresh(name.trim());
};
$('deleteCollection').onclick = () => run('collectionResult', null, async () => {
  const name = current;
  if (!confirm('Delete ' + name + ', with ' + count(about.links, 'link') + ' and ' + count(about.things, 'thing') + '? This cannot be undone.')) return;
  await call('DELETE', at(name));
  clearAnswers();
  await refresh('');
  return 'Deleted ' + name + '.';
});

// A plain link can't send the API key, so with one, the page fetches the file itself.
$('export').onclick = event => {
  if (!sessionStorage.getItem('apiKey')) return;
  event.preventDefault();
  run('collectionResult', null, async () => {
    const name = current;
    const response = await fetch(at(name) + '/export');
    if (!response.ok) throw new Error((await response.json()).error);
    const link = make('a');
    link.href = URL.createObjectURL(await response.blob());
    link.download = name + '.jsonl';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    return 'Exported.';
  });
};
$('importOpen').onclick = () => { $('importForm').hidden = !$('importForm').hidden; };
$('file').onchange = () => { if ($('file').files[0] && !$('importName').value) $('importName').value = $('file').files[0].name.replace(/( \(\d+\))?\.jsonl$/, ''); };
submit('importForm', 'collectionResult', async () => {
  const file = $('file').files[0];
  if (!file) throw new Error('Choose a file.');
  need('importName');
  const name = $('importName').value.trim();
  const mode = $('importMode').value;
  if (!mode && known.includes(name)) throw new Error(name + ' already exists. Choose what to do about that, or import it under another name.');
  if (mode === 'replace' && known.includes(name) && !confirm('Replace everything in ' + name + ' with this file? This cannot be undone.')) return;
  const { types, things, links } = await call('POST', at(name) + '/import' + (mode && '?mode=' + mode), file);
  $('importForm').reset();
  $('importForm').hidden = true;
  clearAnswers();
  await refresh(name);
  return 'Imported ' + count(links, 'link') + ', ' + count(types, 'type') + ', and ' + count(things, 'thing') + ' saved by name or id.';
});

// ── Tabs ───────────────────────────────────────────────────────────────────

const tabs = [...document.querySelectorAll('nav button')];
function open(name) {
  for (const tab of tabs) {
    const chosen = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', chosen);
    tab.tabIndex = chosen ? 0 : -1;
    $(tab.dataset.tab).hidden = !chosen;
  }
  reload();
}
/** Shows what is stored now in the open tab. */
function reload() {
  if (!about) return;
  if (!$('links').hidden) loadLinks();
  if (!$('things').hidden) loadThings();
  if (!$('map').hidden) loadMap();
}
for (const tab of tabs) {
  tab.onclick = () => open(tab.dataset.tab);
  tab.onkeydown = event => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    open(next.dataset.tab);
    next.focus();
  };
}

// ── Asking ─────────────────────────────────────────────────────────────────

const called = thing => thing.name ? thing.name + ' (' + thing.id + ')' : thing.id;
const described = thing => Object.entries(thing.labels || {}).map(([label, value]) => label + ': ' + [].concat(value).join(', ')).join(' · ');

/** Thrown to stop when the page has asked which thing was meant. */
class Unclear extends Error {}

/** Turns a name into an id. If several things have it, asks which one was meant, and "choose" gets the answer. */
async function identify(text, choose, form = 'askForm', answer = 'results') {
  const { results } = await send('POST', '/find', { name: text, limit: 20 });
  const sameId = results.find(thing => thing.id === text);
  if (sameId) return sameId.id;
  const exact = results.filter(thing => thing.exact);
  if (exact.length === 1 || results.length === 1) return (exact[0] || results[0]).id;
  if (!results.length) throw new Error('Nothing here is called “' + text + '”.');
  const parts = [make('p', 'muted', 'Which “' + text + '”?')];
  for (const thing of results) {
    parts.push(button(called(thing), 'Use ' + called(thing), () => { choose(thing.id); $(form).requestSubmit(); }, 'btn quiet gap'), document.createTextNode(' '));
  }
  $(answer).replaceChildren(...parts);
  throw new Unclear();
}
async function identifyOne(id) {
  need(id);
  return identify($(id).value.trim(), chosen => { $(id).value = chosen; });
}
async function identifyLines(id) {
  const ids = [];
  for (const text of lines($(id).value)) {
    ids.push(await identify(text, chosen => { $(id).value = lines($(id).value).map(line => line === text ? chosen : line).join('\n'); }));
  }
  return [...new Set(ids)];
}

function showFollow() {
  const kept = Object.fromEntries([...$('follow').querySelectorAll('select')].map(select => [select.dataset.type, select.value]));
  $('follow').replaceChildren(...about.types.flatMap(({ type }, i) => {
    const select = make('select');
    select.id = 'follow-' + i;
    select.dataset.type = type;
    select.append(new Option('Not chosen', ''), new Option('Forwards', 'out'), new Option('Backwards', 'in'), new Option('Both ways', 'both'));
    select.value = kept[type] || '';
    const label = make('label', 'check', type);
    label.htmlFor = select.id;
    return [label, select];
  }));
}

function linkLine(link) {
  const arrow = link.both_ways ? ' ↔ ' : ' → ';
  const box = make('div');
  box.append(make('div', '', link.from + arrow + link.type + arrow + link.to));
  for (const source of link.sources) {
    const detail = (link.details || []).find(each => each.source === source) || {};
    const row = make('div', 'from');
    const text = ['From ' + source, detail.since && 'since ' + detail.since, detail.until && 'until ' + detail.until, detail.note].filter(Boolean).join(' · ');
    const name = link.from + ' ' + link.type + ' ' + link.to + ', from ' + source;
    row.append(
      make('span', '', text),
      change('Edit', 'Edit ' + name, () => {
        for (const id of ['from', 'type', 'to']) $(id).value = link[id];
        $('reads').value = link.both_ways ? 'both' : '';
        $('linkSource').value = source;
        for (const id of ['since', 'until', 'note']) $(id).value = detail[id] || '';
        say('linkResult', '');
        open('links');
        $('note').focus();
      }),
      change('Remove', 'Remove ' + name, async event => {
        if (!confirm('Remove "' + link.from + ' ' + link.type + ' ' + link.to + '" from the source ' + source + '?')) return;
        event.target.disabled = true;
        try {
          await send('POST', '/links/remove', { links: [{ source, from: link.from, type: link.type, to: link.to }] });
          row.replaceChildren(make('span', '', 'Removed from ' + source + '.'));
          await refresh(undefined, true);
        } catch (err) {
          event.target.disabled = false;
          row.append(make('span', 'error', err.message));
        }
      }),
    );
    box.append(row);
  }
  return box;
}
function showLinks(links) {
  const box = make('div', 'route');
  box.append(...links.map(linkLine));
  return box;
}

function thingHead(thing, extra) {
  const head = make('div', 'hit-head');
  const side = make('div', 'actions');
  if (extra) side.append(make('span', 'muted', extra));
  side.append(
    button('Links', 'Show the links of ' + called(thing), () => showLinksOf(thing.id)),
    change('Edit', 'Edit ' + called(thing), () => editThing(thing.id)),
    change('Delete', 'Delete ' + called(thing), event => deleteThing(thing, event.target)),
  );
  head.append(make('span', '', called(thing)), side);
  return head;
}

function showLinksOf(id) {
  $('question').value = 'connected';
  $('question').onchange();
  $('askForm').reset();
  $('first').value = id;
  $('anyDate').checked = true;
  open('ask');
  $('askForm').requestSubmit();
}

const incomplete = answer => [
  !answer.complete && 'Not the full answer: ' + (answer.stopped_by === 'work' ? 'there were too many links to look through.' : 'there are more than this.'),
  answer.more_steps && 'Links lead further than this. To see more, choose more steps.',
].filter(Boolean).map(text => make('p', 'muted', text));

function showAnswer(kind, answer) {
  const parts = incomplete(answer);
  if (kind === 'route') {
    if (!answer.routes.length) parts.push(make('p', 'muted', 'No connection found within ' + count(answer.searched_steps, 'step') + '.'));
    else parts.push(make('p', 'muted', count(answer.steps, 'step') + ' apart' + (answer.routes.length > 1 ? ', by ' + answer.routes.length + ' routes' : '') + '.'), ...answer.routes.map(route => showLinks(route.flat())));
  } else {
    parts.push(make('p', 'muted', answer.count ? count(answer.count, 'result') + '.' : 'Nothing found.'));
    for (const hit of answer.results) {
      const box = make('div', 'hit');
      box.append(thingHead(hit, hit.steps ? count(hit.steps, 'step') : ''));
      if (hit.labels) box.append(make('div', 'muted', described(hit)));
      box.append(showLinks(hit.route ? hit.route.flat() : hit.links));
      parts.push(box);
    }
  }
  $('results').replaceChildren(...parts);
}

$('question').onchange = () => {
  const kind = $('question').value;
  $('firstBox').hidden = kind === 'shared';
  $('manyBox').hidden = kind !== 'shared';
  $('secondBox').hidden = kind !== 'route';
  $('stepsBox').hidden = kind === 'shared';
  $('stepsLabel').textContent = kind === 'route' ? 'Most steps' : 'Steps';
  $('steps').value = kind === 'route' ? '6' : '1';
  $('filterBox').hidden = $('limitBox').hidden = kind === 'route';
  $('avoidBox').hidden = kind === 'shared';
  $('results').replaceChildren();
};
$('askForm').onsubmit = async event => {
  event.preventDefault();
  const kind = $('question').value;
  $('askButton').disabled = true;
  try {
    needCollection();
    const follow = Object.fromEntries([...$('follow').querySelectorAll('select')].filter(select => select.value).map(select => [select.dataset.type, select.value]));
    const filter = readLabels($('askFilter').value);
    const body = { any_date: $('anyDate').checked };
    if (Object.keys(follow).length) body.follow = follow;
    if (kind !== 'route') {
      if (Object.keys(filter).length) body.filter = filter;
      body.limit = Number($('limit').value);
    }
    if (kind === 'shared') body.things = await identifyLines('many');
    else {
      body.from = await identifyOne('first');
      if (kind === 'route') body.to = await identifyOne('second');
      body[kind === 'route' ? 'max_steps' : 'steps'] = Number($('steps').value);
      body.not_through = await identifyLines('avoid');
    }
    showAnswer(kind, await send('POST', '/' + kind, body));
  } catch (err) {
    if (!(err instanceof Unclear)) $('results').replaceChildren(make('p', 'error', err.message));
  } finally {
    $('askButton').disabled = false;
  }
};

// ── Lists of what is stored ────────────────────────────────────────────────

const PAGE_SIZE = 50;
/** A list that is loaded a page at a time. Returns a function that loads the first page, or the next. */
function pages(countId, listId, buttonId, word, ask, show) {
  let next;
  let turn = 0;
  const load = async first => {
    const mine = ++turn;
    try {
      let answer = { total: 0, complete: true };
      // A collection that isn't saved yet has nothing to list.
      if (known.includes(current)) {
        const [path, body] = ask(first ? {} : { after: next });
        answer = await send('POST', path, { limit: PAGE_SIZE, ...body });
      }
      if (mine !== turn) return;
      const rows = (answer[word + 's'] || []).map(show);
      if (first) $(listId).replaceChildren(...rows);
      else $(listId).append(...rows);
      next = answer.next;
      $(buttonId).hidden = answer.complete;
      say(countId, answer.total ? 'Showing ' + $(listId).children.length.toLocaleString() + ' of ' + count(answer.total, word) + '.' : 'Nothing found.');
    } catch (err) {
      if (mine === turn) say(countId, err.message, true);
    }
  };
  $(buttonId).onclick = () => load(false);
  return load;
}

const moreLinks = pages('linkCount', 'linkList', 'moreLinks', 'link', after => {
  const wanted = { match: $('linkMatch').value.trim(), type: $('linkType').value, source: $('linkFrom').value, state: $('linkState').value };
  return ['/links/list', { ...Object.fromEntries(Object.entries(wanted).filter(([, value]) => value)), ...after }];
}, link => {
  const box = make('div', 'hit route');
  box.append(linkLine({ ...link, sources: [link.source], details: [link] }));
  const names = [link.from_name && link.from + ' is ' + link.from_name, link.to_name && link.to + ' is ' + link.to_name].filter(Boolean).join(' · ');
  if (names) box.append(make('div', 'from', names));
  if (link.state !== 'current') box.append(make('div', 'tag', link.state === 'ended' ? 'Ended' : 'Not started'));
  return box;
});
const loadLinks = () => moreLinks(true);
$('listForm').onsubmit = event => { event.preventDefault(); loadLinks(); };
for (const id of ['linkType', 'linkFrom', 'linkState']) $(id).onchange = loadLinks;
/** Fills a choice of types or sources, and keeps what was chosen if it is still there. */
function fillChoice(id, values) {
  const kept = $(id).value;
  $(id).replaceChildren(new Option('All', ''), ...values.map(value => new Option(value, value)));
  if (values.includes(kept)) $(id).value = kept;
}

// ── Map ────────────────────────────────────────────────────────────────────

const MAP_THINGS = 300;
const MAP_LINKS = 1000;
const COLOURS = ['#3987e5', '#d95926', '#199e70'];
const OTHER = '#94a3b8';
let nodes = [];
let edges = [];
let view = { x: 0, y: 0, zoom: 1 };
let picked = null;
let mapping = 0;

async function loadMap() {
  const turn = ++mapping;
  const about = text => $('mapAbout').replaceChildren(make('p', 'muted', text));
  try {
    if (!known.includes(current)) {
      $('mapBody').hidden = true;
      return about('Nothing stored yet.');
    }
    const text = $('centre').value.trim();
    let id = null;
    let near = null;
    if (text) {
      id = await identify(text, chosen => { $('centre').value = chosen; }, 'mapForm', 'mapAbout');
      near = await send('POST', '/connected', { from: id, steps: Number($('reach').value), any_date: true, limit: MAP_THINGS });
    }
    const answer = await send('POST', '/links/list', { limit: MAP_LINKS, ...(near && { among: [id, ...near.results.map(thing => thing.id)] }) });
    if (turn !== mapping) return;
    arrange(answer.links);
    picked = nodes.find(node => node.id === id) || null;
    $('mapBody').hidden = !nodes.length;
    const size = count(nodes.length, 'thing') + ' and ' + count(edges.length, 'link') + '. ';
    about(!nodes.length ? (id ? 'It has no links.' : 'There are no links yet.')
      : size + (answer.complete && (!near || near.complete) ? (id ? '' : 'That is every link, counting one from several sources once.')
        : near ? 'There are more than fit here. Try fewer steps.'
        : 'These are the first ' + answer.links.length.toLocaleString() + ' of ' + answer.total.toLocaleString() + '. To see the others, choose a thing to look around.'));
    showPicked();
    view = { x: 0, y: 0, zoom: 1 };
    drawMap();
  } catch (err) {
    if (turn !== mapping) return;
    $('mapBody').hidden = true;
    if (!(err instanceof Unclear)) $('mapAbout').replaceChildren(make('p', 'error', err.message));
  }
}

/** Works out what to draw, and where. Links pull things together, and everything else pushes them apart. */
function arrange(links) {
  const byId = new Map();
  const node = (id, name) => {
    if (!byId.has(id)) {
      // A spiral to start from, so that the same links always give the same picture.
      const [turn, out] = [byId.size * 2.4, 20 * Math.sqrt(byId.size + 1)];
      byId.set(id, { id, name, x: Math.cos(turn) * out, y: Math.sin(turn) * out, dx: 0, dy: 0, links: 0, next: new Set() });
    }
    return byId.get(id);
  };
  const byLink = new Map();
  for (const link of links) {
    const key = JSON.stringify([link.from, link.type, link.to, !!link.both_ways]);
    // It counts today if any source says so.
    if (byLink.has(key)) { byLink.get(key).current ||= link.state === 'current'; continue; }
    const [from, to] = [node(link.from, link.from_name), node(link.to, link.to_name)];
    from.links++;
    to.links++;
    from.next.add(to);
    to.next.add(from);
    byLink.set(key, { from, to, type: link.type, both: link.both_ways, current: link.state === 'current' });
  }
  nodes = [...byId.values()];
  edges = [...byLink.values()];

  // Only three colours can always be told apart, so the rest share one.
  const uses = new Map();
  for (const { type } of edges) uses.set(type, (uses.get(type) || 0) + 1);
  const types = [...uses].sort((a, b) => b[1] - a[1]);
  for (const edge of edges) edge.colour = COLOURS[types.findIndex(([type]) => type === edge.type)] || OTHER;
  const key = (colour, text) => {
    const item = make('span', '', text);
    const mark = make('i');
    mark.style.background = colour;
    item.prepend(mark);
    return item;
  };
  const rest = types.slice(COLOURS.length);
  $('legend').replaceChildren(
    ...types.slice(0, COLOURS.length).map(([type, n], i) => key(COLOURS[i], type + ' (' + n.toLocaleString() + ')')),
    ...(rest.length ? [key(OTHER, rest.length === 1 ? rest[0][0] + ' (' + rest[0][1].toLocaleString() + ')' : count(rest.length, 'other type'))] : []),
    ...(edges.some(edge => !edge.current) ? [make('span', '', 'Dashed: ended or not started')] : []),
  );

  const stop = performance.now() + 1500;
  for (let heat = 1; heat > 0.01 && performance.now() < stop; heat *= 0.985) {
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const [x, y] = [a.x - b.x || 0.1, a.y - b.y || 0.1];
        const push = 900 / (x * x + y * y + 20);
        a.dx += x * push; a.dy += y * push;
        b.dx -= x * push; b.dy -= y * push;
      }
      a.dx -= a.x * 0.03; a.dy -= a.y * 0.03;
    }
    for (const { from, to } of edges) {
      const [x, y] = [to.x - from.x, to.y - from.y];
      const length = Math.hypot(x, y) || 1;
      const pull = ((length - 45) / length) * 0.5 / Math.sqrt(Math.min(from.links, to.links));
      from.dx += x * pull; from.dy += y * pull;
      to.dx -= x * pull; to.dy -= y * pull;
    }
    for (const each of nodes) {
      const length = Math.hypot(each.dx, each.dy) || 1;
      const move = Math.min(length, 30) * heat / length;
      each.x += each.dx * move;
      each.y += each.dy * move;
      each.dx = each.dy = 0;
    }
  }
}

function drawMap() {
  if (!nodes.length || $('map').hidden) return;
  const canvas = $('canvas');
  const scale = devicePixelRatio || 1;
  const { clientWidth: width, clientHeight: height } = canvas;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const pen = canvas.getContext('2d');
  pen.scale(scale, scale);
  const range = axis => nodes.reduce(([low, high], node) => [Math.min(low, node[axis]), Math.max(high, node[axis])], [Infinity, -Infinity]);
  const [left, right] = range('x');
  const [top, bottom] = range('y');
  const size = Math.min(2, (width - 80) / (right - left || 1), (height - 60) / (bottom - top || 1)) * view.zoom;
  for (const node of nodes) {
    node.left = width / 2 + view.x + (node.x - (left + right) / 2) * size;
    node.top = height / 2 + view.y + (node.y - (top + bottom) / 2) * size;
    node.size = Math.min(10, 3 + Math.sqrt(node.links));
  }
  const near = node => !picked || node === picked || picked.next.has(node);
  for (const { from, to, colour, both, current } of edges) {
    pen.globalAlpha = !picked || from === picked || to === picked ? (current ? 0.9 : 0.6) : 0.12;
    pen.strokeStyle = pen.fillStyle = colour;
    pen.lineWidth = 1.5;
    pen.setLineDash(current ? [] : [4, 4]);
    pen.beginPath();
    pen.moveTo(from.left, from.top);
    pen.lineTo(to.left, to.top);
    pen.stroke();
    if (both || Math.hypot(to.left - from.left, to.top - from.top) < 30) continue;
    const angle = Math.atan2(to.top - from.top, to.left - from.left);
    pen.save();
    pen.translate(to.left - Math.cos(angle) * (to.size + 1), to.top - Math.sin(angle) * (to.size + 1));
    pen.rotate(angle);
    pen.beginPath();
    pen.moveTo(0, 0);
    pen.lineTo(-7, -3.5);
    pen.lineTo(-7, 3.5);
    pen.fill();
    pen.restore();
  }
  pen.setLineDash([]);
  for (const node of nodes) {
    pen.globalAlpha = near(node) ? 1 : 0.2;
    pen.beginPath();
    pen.arc(node.left, node.top, node.size, 0, 7);
    pen.fillStyle = node === picked ? '#f59e0b' : '#f1f5f9';
    pen.fill();
    pen.strokeStyle = '#1e293b';
    pen.stroke();
  }
  // Names go where there is room, the most linked first.
  pen.font = '11px sans-serif';
  pen.textAlign = 'center';
  pen.fillStyle = '#f1f5f9';
  pen.strokeStyle = '#1e293b';
  pen.lineWidth = 3;
  pen.globalAlpha = 1;
  const taken = [];
  for (const node of [...nodes].filter(near).sort((a, b) => (b === picked) - (a === picked) || b.links - a.links)) {
    if (node.left < 0 || node.left > width || node.top < 0 || node.top > height) continue;
    const full = node.name || node.id;
    const text = full.length > 28 ? full.slice(0, 27) + '…' : full;
    const half = pen.measureText(text).width / 2 + 3;
    const y = node.top + node.size + 11;
    const box = [node.left - half, y - 10, node.left + half, y + 4];
    if (taken.some(other => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
    taken.push(box);
    pen.strokeText(text, node.left, y);
    pen.fillText(text, node.left, y);
  }
}

function showPicked() {
  if (!picked) return $('picked').replaceChildren();
  const box = make('div', 'hit');
  const head = make('div', 'hit-head');
  const side = make('div', 'actions');
  const { id, name } = picked;
  side.append(
    make('span', 'muted', count(picked.links, 'link') + ' here'),
    button('Look around', 'Show what is around ' + called(picked), () => { $('centre').value = id; loadMap(); }),
    button('Links', 'Show the links of ' + called(picked), () => showLinksOf(id)),
    change('Edit', 'Edit ' + called(picked), () => editThing(id)),
  );
  head.append(make('span', '', called({ id, name })), side);
  box.append(head);
  $('picked').replaceChildren(box);
}
function nodeAt(event) {
  const box = $('canvas').getBoundingClientRect();
  const [x, y] = [event.clientX - box.left, event.clientY - box.top];
  let best = null;
  let nearest = 14;
  for (const node of nodes) {
    const distance = Math.hypot(node.left - x, node.top - y);
    if (distance < nearest) [best, nearest] = [node, distance];
  }
  return best;
}
let drag = null;
$('canvas').onpointerdown = event => {
  $('canvas').setPointerCapture(event.pointerId);
  drag = { x: event.clientX, y: event.clientY, moved: false };
};
$('canvas').onpointermove = event => {
  if (!drag) {
    const node = nodeAt(event);
    $('canvas').style.cursor = node ? 'pointer' : '';
    $('canvas').title = node ? called(node) : '';
    return;
  }
  if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
  view.x += event.clientX - drag.x;
  view.y += event.clientY - drag.y;
  drag = { x: event.clientX, y: event.clientY, moved: true };
  drawMap();
};
$('canvas').onpointerup = event => {
  if (drag && !drag.moved) {
    picked = nodeAt(event);
    showPicked();
    drawMap();
  }
  drag = null;
};
$('canvas').onpointercancel = () => { drag = null; };
$('canvas').addEventListener('wheel', event => {
  event.preventDefault();
  const box = $('canvas').getBoundingClientRect();
  const zoom = Math.max(0.5, Math.min(40, view.zoom * Math.exp(-event.deltaY * 0.0015)));
  const by = zoom / view.zoom;
  // Keeps what is under the pointer where it is.
  const [x, y] = [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2];
  view = { x: x - (x - view.x) * by, y: y - (y - view.y) * by, zoom };
  drawMap();
}, { passive: false });
$('mapForm').onsubmit = event => { event.preventDefault(); loadMap(); };
$('mapReset').onclick = () => { view = { x: 0, y: 0, zoom: 1 }; drawMap(); };
addEventListener('resize', drawMap);

// ── Links ──────────────────────────────────────────────────────────────────

/** Sends links. If they have new types, asks before adding those to the list. */
async function sendLinks(path, body) {
  try {
    return await send('PUT', path, body);
  } catch (err) {
    const types = err.answer?.unknown_types;
    if (!types || body.allow_new_types) throw err;
    if (!confirm('Not on the list of types: ' + types.join(', ') + '. Add ' + (types.length === 1 ? 'it' : 'them') + '?')) throw new Error('Nothing was saved.');
    return send('PUT', path, { ...body, allow_new_types: true });
  }
}
submit('linkForm', 'linkResult', async () => {
  needCollection();
  need('from', 'type', 'to', 'linkSource');
  const link = Object.fromEntries(['from', 'type', 'to', 'since', 'until', 'note'].map(id => [id, $(id).value.trim()]).filter(([, value]) => value));
  if ($('reads').value) link.both_ways = true;
  const { added, updated } = await sendLinks('/links', { source: $('linkSource').value.trim(), links: [link] });
  await refresh();
  return added ? 'Added.' : updated ? 'Changed.' : 'That link was already there, just like this.';
});
$('bulkMode').onchange = () => {
  $('bulkNewBox').hidden = $('bulkMode').value === 'remove';
  $('bulkEmptyBox').hidden = $('bulkMode').value !== 'replace';
};
submit('bulkForm', 'bulkResult', async () => {
  needCollection();
  need('bulkSource');
  const source = $('bulkSource').value.trim();
  const mode = $('bulkMode').value;
  let links;
  try { links = JSON.parse($('bulk').value); } catch (err) { throw new Error('That is not valid JSON: ' + err.message); }
  // Also takes a whole request, as written for the API.
  if (links && !Array.isArray(links) && Array.isArray(links.links)) links = links.links;
  if (!Array.isArray(links)) throw new Error('The links must be a list, in square brackets.');
  if (!links.length && !(mode === 'replace' && $('bulkEmpty').checked)) throw new Error(mode === 'replace' ? 'The list is empty, which would remove everything from this source. If that is right, tick “Allow an empty list”.' : 'The list is empty.');
  const extra = $('bulkNew').checked ? { allow_new_types: true } : {};
  let done;
  if (mode === 'remove') {
    if (!confirm('Remove ' + count(links.length, 'link') + ' from the source ' + source + '?')) return;
    const { removed } = await send('POST', '/links/remove', { links: links.map(link => ({ source, from: link?.from, type: link?.type, to: link?.to })) });
    done = 'Removed ' + removed + ' of ' + links.length + '.';
  } else {
    const had = about.sources.find(each => each.source === source);
    if (mode === 'replace' && had && !confirm('Replace the ' + count(had.links, 'link') + ' from ' + source + ' with these ' + links.length + '?')) return;
    const answer = mode === 'replace'
      ? await sendLinks('/sources/' + part(source), { links, ...extra, ...($('bulkEmpty').checked && { allow_empty: true }) })
      : await sendLinks('/links', { source, links, ...extra });
    done = [answer.added + ' added', answer.updated + ' changed', answer.unchanged + ' already there', answer.removed !== undefined && answer.removed + ' removed'].filter(Boolean).join(', ') + '.';
    if (answer.new_types) done += ' New types: ' + answer.new_types.join(', ') + '.';
  }
  await refresh();
  return done;
});

// ── Things ─────────────────────────────────────────────────────────────────

const moreThings = pages('thingCount', 'found', 'moreThings', 'thing', after => {
  const match = $('findName').value.trim();
  const filter = readLabels($('findFilter').value);
  const linked = $('findLinked').value;
  return ['/things/list', { ...(match && { match }), ...(Object.keys(filter).length && { filter }), ...(linked && { linked: linked === 'yes' }), ...after }];
}, thing => {
  const box = make('div', 'hit');
  box.append(thingHead(thing, count(thing.links, 'link')));
  const more = [thing.other_names && 'Also called ' + thing.other_names.join(', '), described(thing), !thing.kept && 'Only mentioned by links'].filter(Boolean).join(' · ');
  if (more) box.append(make('div', 'muted', more));
  return box;
});
const loadThings = () => moreThings(true);
$('findForm').onsubmit = event => { event.preventDefault(); loadThings(); };
$('findLinked').onchange = loadThings;

const editThing = id => run('thingResult', null, async () => {
  const { results } = await send('POST', '/find', { name: id, limit: 1 });
  // An exact id always comes first, unless another thing has it as a name.
  const thing = results.find(each => each.id === id) || (await send('POST', '/find', { name: id, limit: 10000 })).results.find(each => each.id === id);
  if (!thing) throw new Error('That thing is no longer there.');
  $('thingId').value = thing.id;
  $('thingName').value = thing.name || '';
  $('thingOthers').value = (thing.other_names || []).join('\n');
  $('thingLabels').value = writeLabels(thing.labels);
  open('things');
  $('thingName').focus();
  return '';
});
async function deleteThing(thing, pressed) {
  if (!confirm('Delete ' + called(thing) + ' and every link to it, from all sources? This cannot be undone.')) return;
  pressed.disabled = true;
  const box = pressed.closest('.hit');
  try {
    await send('DELETE', '/things/' + part(thing.id));
    box.replaceChildren(make('p', 'muted', 'Deleted ' + called(thing) + ' and its links.'));
    await refresh(undefined, true);
  } catch (err) {
    pressed.disabled = false;
    box.append(make('p', 'error', err.message));
  }
}
submit('thingForm', 'thingResult', async () => {
  needCollection();
  need('thingId');
  const [id, name, others, labels] = [$('thingId').value.trim(), $('thingName').value.trim(), lines($('thingOthers').value), readLabels($('thingLabels').value)];
  await send('PUT', '/things', { things: [{ id, ...(name && { name }), ...(others.length && { other_names: others }), labels }] });
  await refresh();
  return 'Saved ' + id + '.';
});

// ── Types and sources ──────────────────────────────────────────────────────

function showTypes() {
  $('typeNames').replaceChildren(...about.types.map(each => new Option(each.description || '', each.type)));
  showFollow();
  fillChoice('linkType', about.types.map(each => each.type));
  for (const id of ['mergeFrom', 'mergeInto']) {
    const kept = $(id).value;
    $(id).replaceChildren(new Option('Choose a type', ''), ...about.types.map(each => new Option(each.type, each.type)));
    if (about.types.some(each => each.type === kept)) $(id).value = kept;
  }
  const rows = about.types.map(({ type, description, links }) => {
    const box = make('div', 'hit');
    const head = make('div', 'hit-head');
    const side = make('div', 'actions');
    const remove = change('Delete', 'Delete the type ' + type, () => run('typeResult', null, async () => {
      if (!confirm('Delete the type "' + type + '"?')) return;
      await send('DELETE', '/types/' + part(type));
      await refresh();
      return 'Deleted ' + type + '.';
    }));
    remove.disabled = links > 0;
    if (links > 0) remove.title = 'Its links have to be removed first';
    side.append(
      make('span', 'muted', count(links, 'link')),
      change('Describe', 'Describe the type ' + type, () => { $('typeName').value = type; $('typeAbout').value = description || ''; $('typeAbout').focus(); }),
      change('Rename', 'Rename the type ' + type, () => run('typeResult', null, async () => {
        const to = prompt('New name for "' + type + '". Its links change too.', type)?.trim();
        if (!to || to === type) return;
        await send('POST', '/types/rename', { from: type, to });
        await refresh();
        return 'Renamed ' + type + ' to ' + to + '.';
      })),
      remove,
    );
    head.append(make('span', '', type), side);
    box.append(head);
    if (description) box.append(make('div', 'muted', description));
    return box;
  });
  $('typeList').replaceChildren(...(rows.length ? rows : [make('p', 'muted', 'None yet. Links are refused unless their type is on this list.')]));
}
submit('typeForm', 'typeResult', async () => {
  needCollection();
  need('typeName');
  const [type, description] = [$('typeName').value.trim(), $('typeAbout').value.trim()];
  await send('PUT', '/types', { types: [{ type, ...(description && { description }) }] });
  $('typeForm').reset();
  await refresh();
  return 'Saved ' + type + '.';
});

submit('mergeForm', 'typeResult', async () => {
  needCollection();
  const [from, into, keep] = ['mergeFrom', 'mergeInto', 'mergeKeep'].map(id => $(id).value);
  if (!from || !into || from === into) throw new Error('Choose two different types.');
  const had = about.types.find(each => each.type === from);
  if (!confirm('Change ' + count(had.links, 'link') + ' from "' + from + '" to "' + into + '", and take "' + from + '" off the list? This cannot be undone.')) return;
  const { changed, joined } = await send('POST', '/types/merge', { from, into, ...(keep && { keep }) }).catch(err => {
    if (!err.answer?.conflicts) throw err;
    const where = err.answer.examples.slice(0, 3).map(each => each.from + ' and ' + each.to + ' (from ' + each.source + ')').join('; ');
    throw new Error('Nothing was changed. ' + count(err.answer.conflicts, 'link') + ' under both types with different dates, notes or directions, such as: ' + where + '. Choose which to keep, then merge again.');
  });
  await refresh();
  return 'Merged ' + from + ' into ' + into + ': ' + count(changed, 'link') + ' changed' + (joined ? ', and ' + joined + ' joined with the same link' : '') + '.';
});

function showSources() {
  $('sourceNames').replaceChildren(...about.sources.map(each => new Option('', each.source)));
  fillChoice('linkFrom', about.sources.map(each => each.source));
  const rows = about.sources.map(({ source, links, updated_at }) => {
    const box = make('div', 'hit');
    const head = make('div', 'hit-head');
    const side = make('div', 'actions');
    side.append(
      make('span', 'muted', count(links, 'link')),
      change('Replace', 'Replace the links from ' + source, () => { $('bulkSource').value = source; $('bulkMode').value = 'replace'; $('bulkMode').onchange(); open('links'); $('bulk').focus(); }),
      change('Delete', 'Delete the source ' + source, () => run('sourceResult', null, async () => {
        if (!confirm('Delete the source ' + source + ' and its ' + count(links, 'link') + '? This cannot be undone.')) return;
        await send('DELETE', '/sources/' + part(source));
        await refresh();
        return 'Deleted ' + source + '.';
      })),
    );
    head.append(make('span', '', source), side);
    box.append(head, make('div', 'muted', 'Last sent ' + new Date(updated_at).toLocaleString()));
    return box;
  });
  $('sourceList').replaceChildren(...(rows.length ? rows : [make('p', 'muted', 'None yet.')]));
}

refresh();
</script>
</body>
</html>
`;
