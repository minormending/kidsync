// ─────────────────────────────────────────────────────────────────────────────
//  pair-ui — a drop-in "Play on another device" button + dialog.
//
//  Exists so that adding sync to a game is two lines, not an afternoon of
//  building the same modal again. Self-contained: no CSS file, no dependencies,
//  scoped class names, inherits your game's font.
//
//    import { mountPairButton } from "./kidsync/pair-ui.js";
//    mountPairButton(sync, document.querySelector("#settings"));
// ─────────────────────────────────────────────────────────────────────────────

const CSS = `
.ks-wrap { font-family: inherit; }
.ks-btn {
  font: inherit; font-size: 1rem; font-weight: 600; cursor: pointer;
  padding: .7em 1.1em; border-radius: 999px; border: 2px solid currentColor;
  background: transparent; color: inherit; display: inline-flex; gap: .5em;
  align-items: center; line-height: 1;
}
.ks-btn:hover { background: rgba(0,0,0,.06); }
.ks-dot { width: .6em; height: .6em; border-radius: 50%; background: #9aa0a6; flex: none; }
.ks-dot[data-s="synced"]  { background: #24a148; }
.ks-dot[data-s="offline"]  { background: #f1c21b; }
.ks-dot[data-s="connecting"] { background: #4589ff; }
.ks-back {
  position: fixed; inset: 0; background: rgba(0,0,0,.55);
  display: grid; place-items: center; padding: 1rem; z-index: 9999;
}
.ks-card {
  background: #fff; color: #111; border-radius: 1.25rem; padding: 1.75rem;
  max-width: 26rem; width: 100%; box-shadow: 0 1.5rem 3rem rgba(0,0,0,.3);
  text-align: center;
}
.ks-card h2 { margin: 0 0 .35em; font-size: 1.35rem; }
.ks-card p { margin: 0 0 1.1em; font-size: .95rem; line-height: 1.5; color: #444; }
.ks-code {
  font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 1.5rem;
  font-weight: 700; letter-spacing: .04em; background: #f1f3f5; color: #111;
  padding: .7em .5em; border-radius: .6rem; word-break: break-all; margin-bottom: 1em;
  user-select: all;
}
.ks-input {
  font: inherit; font-size: 1.05rem; text-align: center; width: 100%;
  padding: .7em; border: 2px solid #ccc; border-radius: .6rem; margin-bottom: .9em;
  text-transform: uppercase; box-sizing: border-box;
}
.ks-row { display: flex; gap: .5em; flex-wrap: wrap; justify-content: center; }
.ks-row .ks-btn { flex: 1 1 auto; justify-content: center; }
.ks-primary { background: #111; color: #fff; border-color: #111; }
.ks-primary:hover { background: #333; }
.ks-err { color: #c21e2b; font-size: .9rem; min-height: 1.3em; margin: 0 0 .6em; }
.ks-quiet { background: none; border: none; text-decoration: underline; padding: .4em; font-weight: 400; }
@media (prefers-color-scheme: dark) {
  .ks-card { background: #1e1f22; color: #eee; }
  .ks-card p { color: #b8babf; }
  .ks-code { background: #2a2c30; color: #eee; }
  .ks-input { background: #2a2c30; color: #eee; border-color: #45474d; }
  .ks-primary { background: #eee; color: #111; border-color: #eee; }
  .ks-btn:hover { background: rgba(255,255,255,.08); }
}
`;

const MESSAGES = {
  malformed: "That doesn't look like a full code. It should be three words and three numbers.",
  "not-found": "No game found with that code. Check for typos, or make a new code on the other device.",
  network: "Couldn't reach the internet. Check the connection and try again.",
  "not-configured": "Sharing isn't set up in this game yet.",
};

let stylesInjected = false;
function injectStyles() {
  if (stylesInjected) return;
  const el = document.createElement("style");
  el.textContent = CSS;
  document.head.appendChild(el);
  stylesInjected = true;
}

export function mountPairButton(sync, container, {
  label = "Play on another device",
} = {}) {
  injectStyles();

  const wrap = document.createElement("div");
  wrap.className = "ks-wrap";
  const btn = document.createElement("button");
  btn.className = "ks-btn";
  btn.type = "button";
  const dot = document.createElement("span");
  dot.className = "ks-dot";
  const text = document.createElement("span");
  btn.append(dot, text);
  wrap.append(btn);
  (container || document.body).append(wrap);

  const refreshButton = () => {
    dot.dataset.s = sync.status;
    text.textContent = sync.roomCode ? "Connected" : label;
    btn.setAttribute(
      "aria-label",
      sync.roomCode ? `Connected, status ${sync.status}. Open sharing options.` : label
    );
  };
  refreshButton();

  // Keep the indicator honest without the game having to wire anything up.
  const unsubscribe = sync.onStatusChange(refreshButton);

  function openDialog() {
    const back = document.createElement("div");
    back.className = "ks-back";
    back.setAttribute("role", "dialog");
    back.setAttribute("aria-modal", "true");

    const card = document.createElement("div");
    card.className = "ks-card";
    back.append(card);

    const close = () => {
      back.remove();
      document.removeEventListener("keydown", onKey);
      refreshButton();
      btn.focus();
    };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    back.addEventListener("click", (e) => { if (e.target === back) close(); });

    function renderConnected() {
      card.innerHTML = `
        <h2>Connected</h2>
        <p>This device is sharing progress. Enter this code on another device to
           add it too.</p>
        <div class="ks-code">${sync.roomCode}</div>
        <div class="ks-row">
          <button class="ks-btn ks-primary" data-act="done">Done</button>
        </div>
        <div class="ks-row" style="margin-top:.6em">
          <button class="ks-btn ks-quiet" data-act="leave">Stop sharing on this device</button>
        </div>`;
      card.querySelector('[data-act="done"]').onclick = close;
      card.querySelector('[data-act="leave"]').onclick = () => { sync.leaveRoom(); renderStart(); };
      card.querySelector('[data-act="done"]').focus();
    }

    function renderStart() {
      card.innerHTML = `
        <h2>Play on another device</h2>
        <p>Get a code on this device, then type it on the other one to keep your
           progress together.</p>
        <div class="ks-row">
          <button class="ks-btn ks-primary" data-act="create">Get a code</button>
          <button class="ks-btn" data-act="join">I have a code</button>
        </div>
        <div class="ks-row" style="margin-top:.6em">
          <button class="ks-btn ks-quiet" data-act="cancel">Not now</button>
        </div>`;
      card.querySelector('[data-act="cancel"]').onclick = close;
      card.querySelector('[data-act="join"]').onclick = renderJoin;
      card.querySelector('[data-act="create"]').onclick = async (e) => {
        e.target.disabled = true;
        e.target.textContent = "Making a code…";
        try { await sync.createRoom(); renderConnected(); }
        catch (err) {
          // Strip the internal log prefix — this string is read by a child.
          const msg = String(err.message || "").replace(/^\[kidsync\]\s*/, "") ||
            "Something went wrong.";
          card.innerHTML = `<h2>Couldn't get a code</h2><p>${msg}</p>
            <div class="ks-row"><button class="ks-btn ks-primary" data-act="cancel">Close</button></div>`;
          card.querySelector('[data-act="cancel"]').onclick = close;
        }
      };
      card.querySelector('[data-act="create"]').focus();
    }

    function renderJoin() {
      card.innerHTML = `
        <h2>Enter the code</h2>
        <p>Type the code shown on the other device.</p>
        <input class="ks-input" placeholder="WORD-WORD-WORD-123"
               autocomplete="off" autocapitalize="characters" spellcheck="false"
               aria-label="Sharing code">
        <p class="ks-err" role="alert"></p>
        <div class="ks-row">
          <button class="ks-btn ks-primary" data-act="go">Connect</button>
          <button class="ks-btn" data-act="back">Back</button>
        </div>`;
      const input = card.querySelector(".ks-input");
      const err = card.querySelector(".ks-err");
      const go = card.querySelector('[data-act="go"]');
      card.querySelector('[data-act="back"]').onclick = renderStart;

      const attempt = async () => {
        err.textContent = "";
        go.disabled = true;
        go.textContent = "Connecting…";
        const res = await sync.joinRoom(input.value);
        if (res.ok) return renderConnected();
        err.textContent = MESSAGES[res.reason] || "Something went wrong. Try again.";
        go.disabled = false;
        go.textContent = "Connect";
      };
      go.onclick = attempt;
      input.onkeydown = (e) => { if (e.key === "Enter") attempt(); };
      input.focus();
    }

    document.body.append(back);
    sync.roomCode ? renderConnected() : renderStart();
  }

  btn.onclick = openDialog;
  return {
    refresh: refreshButton,
    open: openDialog,
    element: wrap,
    destroy() { unsubscribe(); wrap.remove(); },
  };
}
