const STUDIO_CSP = [
  "default-src 'none'",
  "base-uri 'none'",
  "connect-src 'none'",
  "font-src 'none'",
  "form-action 'none'",
  "frame-src 'self'",
  "img-src data:",
  "object-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "worker-src 'none'",
].join('; ')

export const STUDIO_CSS = String.raw`
:root{
  color-scheme:light;
  --paper:#ffffff;
  --canvas:#eef1f5;
  --band:#f7f8fa;
  --ink:#17202c;
  --muted:#596674;
  --faint:#7d8895;
  --line:#d8dee6;
  --line-soft:#e8ecf1;
  --blue:#245fc7;
  --blue-dark:#174a9f;
  --blue-soft:#e9f0fc;
  --green:#147653;
  --green-soft:#e5f3ec;
  --amber:#9a570a;
  --amber-soft:#fff0dc;
  --red:#b52d36;
  --red-soft:#fcebed;
  --shadow:0 12px 34px rgba(25,37,56,.08);
}
*{box-sizing:border-box}
html{min-width:320px;background:var(--canvas)}
body{
  min-height:100vh;margin:0;color:var(--ink);background:var(--canvas);
  font:14px/1.5 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
}
button,input,textarea{font:inherit}
button,a,input,textarea,summary{ -webkit-tap-highlight-color:transparent }
button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,summary:focus-visible,.dropzone:focus-visible{
  outline:2px solid var(--blue);outline-offset:2px;
}
[hidden]{display:none!important}
.svg-sprite{position:absolute;width:0;height:0;overflow:hidden}
.icon{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.topbar{
  display:flex;align-items:center;justify-content:space-between;min-height:58px;padding:0 28px;
  border-bottom:1px solid var(--line);background:var(--paper);
}
.brand{display:flex;align-items:center;gap:10px;min-width:0}
.brand-mark{display:grid;place-items:center;width:30px;height:30px;border-radius:7px;color:#fff;background:var(--ink)}
.brand-mark .icon{width:18px;height:18px}
.brand-copy{display:flex;align-items:baseline;gap:7px;white-space:nowrap}
.brand-copy strong{font-size:15px;letter-spacing:-.01em}
.brand-copy span{padding-left:7px;border-left:1px solid var(--line);color:var(--muted);font-size:13px}
.top-actions{display:flex;align-items:center;gap:16px;font-size:13px}
.top-actions a{color:var(--muted);text-decoration:none}
.top-actions a:hover{color:var(--ink);text-decoration:underline;text-underline-offset:3px}
.local-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid #b8d9ca;border-radius:999px;color:var(--green);background:var(--green-soft);font-weight:600}
.local-badge .icon{width:13px;height:13px}
main{width:min(1480px,100%);margin:0 auto;padding:30px 28px 44px}
.intro{
  display:grid;grid-template-columns:minmax(0,1.2fr) minmax(300px,.8fr);align-items:end;gap:48px;
  padding:8px 2px 26px;
}
.eyebrow{margin:0 0 8px;color:var(--blue);font-size:11px;font-weight:750;letter-spacing:.12em}
.intro h1{margin:0;max-width:760px;font-size:38px;line-height:1.08;letter-spacing:-.035em}
.intro>p{max-width:570px;margin:0 0 3px;color:var(--muted);font-size:15px;line-height:1.65}
.workspace{
  display:grid;grid-template-columns:minmax(330px,390px) minmax(0,1fr);min-height:760px;
  border:1px solid var(--line);background:var(--paper);box-shadow:var(--shadow);
}
.controls{min-width:0;border-right:1px solid var(--line);background:var(--band)}
.control-section{padding:20px;border-bottom:1px solid var(--line)}
.control-section:last-child{border-bottom:0}
.section-head{display:flex;align-items:flex-start;gap:10px;margin-bottom:14px}
.step{display:grid;place-items:center;width:22px;height:22px;flex:none;margin-top:1px;border:1px solid #b8cae9;border-radius:50%;color:var(--blue);background:var(--blue-soft);font-size:11px;font-weight:750}
.section-head h2{margin:0;font-size:14px;line-height:1.35}
.section-head p{margin:3px 0 0;color:var(--muted);font-size:12px;line-height:1.5}
.dropzone{
  display:flex;align-items:center;justify-content:center;min-height:92px;padding:16px;gap:12px;
  border:1px dashed #9eabb9;background:var(--paper);cursor:pointer;text-align:left;
  transition:border-color 120ms ease,background-color 120ms ease;
}
.dropzone:hover,.dropzone.dragging{border-color:var(--blue);background:var(--blue-soft)}
.dropzone-icon{display:grid;place-items:center;width:34px;height:34px;flex:none;border:1px solid var(--line);background:var(--band);color:var(--blue)}
.dropzone strong,.dropzone span{display:block}
.dropzone strong{font-size:13px}
.dropzone span{margin-top:2px;color:var(--muted);font-size:11px;line-height:1.45}
.paste-drawer{margin-top:10px;border:1px solid var(--line);background:var(--paper)}
.paste-drawer summary{padding:8px 10px;color:var(--muted);cursor:pointer;font-size:12px}
.paste-drawer summary:hover{color:var(--ink)}
.paste-body{padding:0 10px 10px}
.paste-body textarea{
  display:block;width:100%;min-height:112px;resize:vertical;padding:9px 10px;border:1px solid var(--line);
  border-radius:0;color:var(--ink);background:#fbfcfd;font:11px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
}
.paste-actions{display:flex;justify-content:flex-end;margin-top:8px}
.import-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px}
.source-meta{min-width:0;color:var(--faint);font-size:11px;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.message{margin-top:12px;padding:9px 10px;border-left:3px solid var(--green);background:var(--green-soft);color:#174f3b;font-size:12px;line-height:1.45;overflow-wrap:anywhere}
.message[data-tone=error]{border-left-color:var(--red);background:var(--red-soft);color:var(--red)}
.message[data-tone=warn]{border-left-color:var(--amber);background:var(--amber-soft);color:var(--amber)}
.button{
  display:inline-flex;align-items:center;justify-content:center;min-height:34px;padding:0 12px;gap:7px;
  border:1px solid var(--line);border-radius:4px;color:var(--ink);background:var(--paper);cursor:pointer;
  font-size:12px;font-weight:650;white-space:nowrap;
}
.button:hover:not(:disabled){border-color:#aeb8c4;background:#fff}
.button:disabled{opacity:.45;cursor:not-allowed}
.button.primary{border-color:var(--blue);color:#fff;background:var(--blue)}
.button.primary:hover:not(:disabled){border-color:var(--blue-dark);background:var(--blue-dark)}
.button.quiet{border-color:transparent;background:transparent;color:var(--blue)}
.button.quiet:hover:not(:disabled){background:var(--blue-soft)}
.field{display:block}
.field>span,.field-label{display:block;margin-bottom:6px;color:var(--muted);font-size:12px;font-weight:600}
.text-input{
  width:100%;height:36px;padding:0 10px;border:1px solid var(--line);border-radius:0;
  color:var(--ink);background:var(--paper);font-size:13px;
}
.text-input::placeholder{color:#96a0ab}
.control-block{padding-top:15px;margin-top:15px;border-top:1px solid var(--line-soft)}
.toggle-actions{display:flex;align-items:center;flex-wrap:wrap;gap:5px}
.toggle-actions .button{min-height:28px;padding:0 8px;font-size:11px}
.selection-count{margin-left:auto;color:var(--faint);font-size:11px;white-space:nowrap}
.turn-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:10px;max-height:160px;overflow:auto}
.turn-option{display:flex;align-items:flex-start;min-width:0;padding:7px 8px;gap:7px;border:1px solid var(--line);background:var(--paper);cursor:pointer}
.turn-option:has(input:checked){border-color:#aac1e8;background:var(--blue-soft)}
.turn-option input{width:14px;height:14px;flex:none;margin:1px 0 0;accent-color:var(--blue)}
.turn-option strong,.turn-option small{display:block}
.turn-option strong{font-size:11px;line-height:1.35}
.turn-option small{margin-top:2px;color:var(--muted);font-size:10px}
.toggle-list{display:grid;gap:8px;margin-top:10px}
.toggle{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;gap:8px;padding:8px 10px;border:1px solid var(--line);background:var(--paper);cursor:pointer}
.toggle input{width:15px;height:15px;margin:1px 0 0;accent-color:var(--blue)}
.toggle strong,.toggle small{display:block}
.toggle strong{font-size:12px}
.toggle small{margin-top:2px;color:var(--muted);font-size:10.5px;line-height:1.45}
.toggle:has(input:disabled){cursor:default;opacity:.58}
.facts{display:grid;grid-template-columns:1fr 1fr;margin-top:12px;border:1px solid var(--line);background:var(--paper)}
.fact{padding:9px 10px;border-right:1px solid var(--line)}
.fact:last-child{border-right:0}
.fact span,.fact strong{display:block}
.fact span{color:var(--faint);font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.06em}
.fact strong{margin-top:2px;font-size:13px;font-variant-numeric:tabular-nums}
.export-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.export-actions .button{min-height:38px}
.export-actions .wide{grid-column:1/-1}
.snapshot-row{grid-column:1/-1;padding-top:8px;border-top:1px solid var(--line-soft)}
.snapshot-row .button{width:100%}
.preview{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--paper)}
.preview-head{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;padding:20px 22px 15px}
.preview-head h2{margin:0;font-size:16px;line-height:1.35}
.preview-head p{margin:3px 0 0;color:var(--muted);font-size:12px}
.preview-counts{text-align:right;color:var(--faint);font-size:11px;line-height:1.5;white-space:nowrap}
.preview-counts strong{display:block;color:var(--ink);font-size:13px}
.tabs{display:flex;min-height:38px;padding:0 22px;gap:2px;border-top:1px solid var(--line);border-bottom:1px solid var(--line);background:var(--band)}
.tab{display:inline-flex;align-items:center;padding:0 12px;border:0;border-bottom:2px solid transparent;color:var(--muted);background:transparent;cursor:pointer;font-size:12px;font-weight:650}
.tab:hover{color:var(--ink)}
.tab[aria-selected=true]{border-bottom-color:var(--blue);color:var(--blue);background:var(--paper)}
.preview-stage{position:relative;flex:1;min-height:610px;padding:18px 22px;background:#edf0f4;overflow:hidden}
.empty-preview{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;min-height:520px;padding:24px;border:1px dashed #aeb8c3;color:var(--muted);background:rgba(255,255,255,.62);text-align:center}
.empty-preview-icon{display:grid;place-items:center;width:42px;height:42px;margin-bottom:12px;border:1px solid var(--line);background:var(--paper);color:var(--blue)}
.empty-preview strong{color:var(--ink);font-size:14px}
.empty-preview p{max-width:440px;margin:5px 0 0;font-size:12px;line-height:1.55}
.html-preview{display:block;width:100%;height:100%;min-height:574px;border:1px solid #bdc6d1;background:#fff;box-shadow:0 8px 24px rgba(28,40,58,.1)}
.markdown-preview{
  width:100%;height:100%;min-height:574px;max-height:760px;margin:0;padding:18px;overflow:auto;
  border:1px solid #bdc6d1;color:#202a36;background:#fff;box-shadow:0 8px 24px rgba(28,40,58,.1);
  white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.65 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
}
.preview-foot{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:40px;padding:0 22px;border-top:1px solid var(--line);color:var(--faint);font-size:11px}
.preview-foot span:last-child{text-align:right}
.page-foot{display:flex;align-items:flex-start;justify-content:space-between;gap:30px;padding:16px 2px 0;color:var(--muted);font-size:11px;line-height:1.6}
.page-foot p{max-width:860px;margin:0}
.page-foot a{color:var(--muted);text-decoration:underline;text-underline-offset:3px}
.page-foot a:hover{color:var(--ink)}
@media(max-width:1040px){
  .intro{grid-template-columns:1fr;gap:12px}
  .workspace{grid-template-columns:minmax(310px,360px) minmax(0,1fr)}
  .preview-stage{padding:14px}
}
@media(max-width:820px){
  .topbar{padding:0 18px}
  main{padding:22px 18px 34px}
  .workspace{grid-template-columns:1fr}
  .controls{border-right:0;border-bottom:1px solid var(--line)}
  .preview-stage{min-height:520px}
  .html-preview,.markdown-preview{min-height:480px}
}
@media(max-width:560px){
  .topbar{min-height:54px;padding:0 14px}
  .brand-copy span{display:none}
  .top-actions{gap:10px}
  .local-badge{padding:4px 6px;font-size:11px}
  .top-actions>a:first-of-type{display:none}
  main{padding:18px 12px 28px}
  .intro{padding:2px 2px 18px}
  .intro h1{font-size:30px;line-height:1.1}
  .intro>p{font-size:14px}
  .control-section,.preview-head{padding:16px}
  .preview-counts{display:none}
  .tabs{padding:0 10px}
  .preview-stage{min-height:440px;padding:10px}
  .empty-preview,.html-preview,.markdown-preview{min-height:410px}
  .preview-foot{display:block;padding:9px 12px}
  .preview-foot span{display:block}
  .preview-foot span:last-child{margin-top:2px;text-align:left}
  .page-foot{display:block}
  .page-foot a{display:inline-block;margin-top:6px}
  .export-actions{grid-template-columns:1fr}
  .export-actions .wide{grid-column:auto}
  .snapshot-row{grid-column:auto}
}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
`

export const STUDIO_MARKUP = String.raw`
<svg class="svg-sprite" aria-hidden="true">
  <symbol id="i-logo" viewBox="0 0 24 24"><path d="M5 6h14v3h-8v3h7v3h-7v5H5z"/></symbol>
  <symbol id="i-shield" viewBox="0 0 24 24"><path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1 1 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></symbol>
  <symbol id="i-upload" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/></symbol>
  <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2.1 12a10.9 10.9 0 0 1 19.8 0 10.9 10.9 0 0 1-19.8 0"/><circle cx="12" cy="12" r="3"/></symbol>
  <symbol id="i-copy" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></symbol>
  <symbol id="i-download" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></symbol>
  <symbol id="i-code" viewBox="0 0 24 24"><path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/></symbol>
  <symbol id="i-file" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h6"/></symbol>
</svg>
<header class="topbar">
  <div class="brand">
    <span class="brand-mark"><svg class="icon"><use href="#i-logo"></use></svg></span>
    <span class="brand-copy"><strong>Agent Replay</strong><span>Studio</span></span>
  </div>
  <nav class="top-actions" aria-label="Project links">
    <span class="local-badge"><svg class="icon"><use href="#i-shield"></use></svg>Local only</span>
    <a href="./">Synthetic demo</a>
    <a href="https://github.com/forrestsweet/dsh-agent-replay" rel="noopener noreferrer">GitHub</a>
  </nav>
</header>
<main>
  <section class="intro">
    <div>
      <p class="eyebrow">PRIVACY-FIRST SHARE WORKFLOW</p>
      <h1>Turn an agent transcript into a safer share file.</h1>
    </div>
    <p>Load a snapshot or dsh-turn-export JSON. Pick turns, inspect the exact sanitized result, and download HTML, Markdown, or a reopenable snapshot. Processing stays in this browser tab.</p>
  </section>

  <div class="workspace">
    <aside class="controls" aria-label="Import and export settings">
      <section class="control-section">
        <div class="section-head">
          <span class="step">1</span>
          <div><h2>Load transcript</h2><p>Open a local JSON file, paste one, or try the synthetic sample.</p></div>
        </div>
        <div id="dropZone" class="dropzone" role="button" tabindex="0">
          <span class="dropzone-icon"><svg class="icon"><use href="#i-upload"></use></svg></span>
          <span><strong>Drop a JSON file here</strong><span>or choose a file from this device</span></span>
          <input id="fileInput" type="file" accept=".json,application/json" hidden>
        </div>
        <details class="paste-drawer">
          <summary>Paste JSON instead</summary>
          <div class="paste-body">
            <textarea id="pasteInput" spellcheck="false" placeholder="Paste an Agent Replay snapshot or dsh-turn-export JSON"></textarea>
            <div class="paste-actions"><button id="pasteButton" class="button quiet" type="button">Load pasted JSON</button></div>
          </div>
        </details>
        <div class="import-row">
          <button id="sampleButton" class="button" type="button">Load synthetic sample</button>
          <span id="sourceMeta" class="source-meta">No file loaded</span>
        </div>
        <div id="message" class="message" role="status" aria-live="polite" hidden></div>
      </section>

      <section class="control-section">
        <div class="section-head">
          <span class="step">2</span>
          <div><h2>Choose what leaves the browser</h2><p>The latest turn is selected first. Trace data and attachment markers stay off until you opt in.</p></div>
        </div>
        <label class="field">
          <span>Share title</span>
          <input id="titleInput" class="text-input" type="text" maxlength="200" disabled placeholder="Agent Replay">
        </label>
        <div class="control-block">
          <span class="field-label">Turns</span>
          <div class="toggle-actions">
            <button id="latestButton" class="button" type="button" disabled>Latest</button>
            <button id="allButton" class="button" type="button" disabled>All</button>
            <button id="clearButton" class="button" type="button" disabled>Clear</button>
            <span id="selectionCount" class="selection-count">0 selected</span>
          </div>
          <div id="turnList" class="turn-list"></div>
        </div>
        <div class="toggle-list">
          <label class="toggle">
            <input id="traceToggle" type="checkbox" disabled>
            <span><strong>Include tool, command, and error trace</strong><small>Opt in only when those intermediate details are safe to share.</small></span>
          </label>
          <label class="toggle">
            <input id="attachmentToggle" type="checkbox" disabled>
            <span><strong>Keep attachment placeholders</strong><small id="attachmentHint">No attachment markers are loaded. Attachment bytes are never read or embedded.</small></span>
          </label>
        </div>
        <div class="facts" aria-label="Export summary">
          <div class="fact"><span>Included</span><strong id="includedCount">0 events</strong></div>
          <div class="fact"><span>Redactions</span><strong id="redactionCount">0 applied</strong></div>
        </div>
      </section>

      <section class="control-section">
        <div class="section-head">
          <span class="step">3</span>
          <div><h2>Review and export</h2><p>The preview matches the generated files exactly. Check paths, links, and names before publishing.</p></div>
        </div>
        <div class="export-actions">
          <button id="downloadHtml" class="button primary" type="button" disabled><svg class="icon"><use href="#i-download"></use></svg>HTML</button>
          <button id="downloadMarkdown" class="button" type="button" disabled><svg class="icon"><use href="#i-code"></use></svg>Markdown</button>
          <button id="copyMarkdown" class="button wide" type="button" disabled><svg class="icon"><use href="#i-copy"></use></svg><span id="copyLabel">Copy Markdown</span></button>
          <div class="snapshot-row">
            <button id="downloadSnapshot" class="button" type="button" disabled><svg class="icon"><use href="#i-file"></use></svg>Export reopenable snapshot JSON</button>
          </div>
        </div>
      </section>
    </aside>

    <section class="preview" aria-label="Final export preview">
      <header class="preview-head">
        <div><h2 id="previewTitle">Final export preview</h2><p id="previewHint">Load a transcript to inspect what will leave this browser.</p></div>
        <div class="preview-counts"><strong id="previewEvents">0 events</strong><span id="previewTurns">0 turns selected</span></div>
      </header>
      <div class="tabs" role="tablist" aria-label="Preview format">
        <button id="htmlTab" class="tab" type="button" role="tab" aria-selected="true" aria-controls="htmlPreview">HTML replay</button>
        <button id="markdownTab" class="tab" type="button" role="tab" aria-selected="false" aria-controls="markdownPreview">Markdown</button>
      </div>
      <div class="preview-stage">
        <div id="emptyPreview" class="empty-preview">
          <span class="empty-preview-icon"><svg class="icon"><use href="#i-eye"></use></svg></span>
          <strong>Nothing loaded yet</strong>
          <p>Load an Agent Replay snapshot or a dsh-turn-export JSON file. You can also paste JSON or open the synthetic sample without downloading anything.</p>
        </div>
        <iframe id="htmlPreview" class="html-preview" sandbox="allow-scripts" referrerpolicy="no-referrer" title="Interactive HTML replay preview" hidden></iframe>
        <pre id="markdownPreview" class="markdown-preview" tabindex="0" hidden></pre>
      </div>
      <footer class="preview-foot">
        <span>System context, live events, hidden reasoning, and unselected turns are omitted.</span>
        <span>No uploads. No network APIs. Review before sharing.</span>
      </footer>
    </section>
  </div>

  <footer class="page-foot">
    <p>Agent Replay and this Studio were built with Codex (OpenAI) assistance. This page does not disguise automated output as human writing. Redaction is a safety net, not a guarantee, so review every file before publishing.</p>
    <a href="https://github.com/forrestsweet/dsh-agent-replay" rel="noopener noreferrer">Source and privacy model</a>
  </footer>
</main>
`

function inlineScript(source: string): string {
  return source.replace(/<\/script/gi, '<\\u002fscript').replace(/<!--/g, '<\\u0021--')
}

export function studioHtml(bundle: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${STUDIO_CSP}">
<meta name="referrer" content="no-referrer">
<meta name="generator" content="Agent Replay Studio; built with Codex (OpenAI) assistance">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%2317202c'/%3E%3Cpath d='M9 9h14v3H12v3h9v3h-9v5H9z' fill='white'/%3E%3C/svg%3E">
<title>Agent Replay Studio - local transcript redaction and export</title>
<style>${STUDIO_CSS}</style>
</head>
<body>
${STUDIO_MARKUP}
<script>${inlineScript(bundle)}</script>
</body>
</html>
`
}
