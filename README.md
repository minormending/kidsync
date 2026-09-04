# kidsync

Live cross-device state sync for static GitHub Pages games. No backend to run,
no CLI, no deploy step, no credentials that expire.

**This directory is the canonical copy.** Five apps vendor it —
`behaviour-garden`, `tidy-up`, `learn-letters`, `crest-cards` and
`crystal-pilot-mobile`, listed in [`consumers`](consumers).
Edit the files here, run `tools/install`, commit in each app. Never edit an app's
`sync/` folder directly; `tools/check` exists to catch it when you do.

Written to be re-readable. If you are back here after six months having
forgotten everything, start at **[Mental model](#mental-model)** and then
**[Nothing is syncing](#nothing-is-syncing)**.

Anything tying this to a *particular* Firebase project — the console
walkthrough, and how to find the project again — lives in `SETUP.local.md`,
which is gitignored and deliberately not published. This file covers how the
code works; that one covers which instance it talks to.

---

## Mental model

There are only three moving parts.

1. **`localStorage` is the game's real save file.** The game reads and writes it
   and works completely offline, with no room, with no Firebase config, forever.
   Sync is a bonus layer on top. If Firebase vanished tomorrow, your games keep
   working — they just stop sharing.
2. **A "room" is one key in a Firebase Realtime Database**, named after a code
   like `TIGER-COMET-BANJO-472`. Every device holding that code reads and writes
   that one key, and Firebase pushes changes to the others in milliseconds.
3. **The code *is* the password.** There are no accounts and no logins. Two
   billion possible codes is what keeps a room private.

That's it. There is no server, no build, no secret.

---

## What it needs

One Firebase project, set up once and then left alone. Rooms are namespaced by
game name, so a single project serves any number of games — there is no reason
to make a second.

Three things have to be true of that project:

- **Realtime Database**, not Firestore. They are different products and this
  code is RTDB-specific.
- The rules from [`firebase-rules.json`](firebase-rules.json) published on it.
  What each rule does, and what it does *not* protect you from, is in
  [`RULES-EXPLAINED.md`](RULES-EXPLAINED.md).
- **Anonymous** sign-in enabled. Nobody ever types anything; each device
  silently gets an identity so the rules can require one and pin every write to
  it. Without it, writes are refused with `PERMISSION_DENIED` once those rules
  are live.

Then paste that project's config into the app's own `sync/firebase-config.js`.
The copy in this repo is a template on purpose and is never copied outward.
Nothing in it expires, rotates, or needs revisiting.

### Is it safe that `firebase-config.js` is public?

Yes, and it's meant to be. Those values are an *address*, not a *password* —
Firebase publishes them in client-side code by design. Commit them in the app
repos; the browser has to load them. Your actual protection is the security
rules. This is exactly why this approach
beats the "GitHub token in your JS" idea: there is no secret to leak, so there
is nothing GitHub's secret scanner will revoke on you.

---

## Which files are shared, and which are not

Only these travel between apps, and they are byte-identical in all of them:

| File | What it is |
| --- | --- |
| `kidsync.js` | the sync engine |
| `bridge.js` | joins a host app's classic scripts to this ES module |
| `firebase-rules.json` | the database rules |
| `RULES-EXPLAINED.md` | what each rule does and why |

`firebase-config.js` is **not** in that list, and the omission is load-bearing.
It is per-deployment rather than shared code, and the copy here is a placeholder
template — so copying it outward would overwrite every app's working config with
`PASTE_ME` and break all of them at once. Each app keeps its own. To point a new
game at an existing project, copy the config from an app that already works.

Everything else is **app-specific and belongs in the app's own repo**: what its
state looks like, how two of them merge, and what the pairing UI looks like. All
three apps have a different merge and a different UI, and that is correct — a
garden's additive day-merge and a phonics app's "a miss must keep counting" rule
are not the same problem, and each app's panel should look like itself.

### Why vendor at all

Copying a file into three repos is not usually the answer. Here it is, because
all three apps are offline-first with no build step, and two precache these files
in a service worker. A submodule would not survive Pages' deploy-from-branch; an
npm package needs a build step none of them have; and importing from one shared
origin would put a cross-origin runtime dependency in the middle of apps whose
whole point is working with no signal.

The fifth is a different shape from the other four and worth knowing about:
`crystal-pilot-mobile` is ES modules end to end, so it imports `kidsync.js`
directly and never loads `bridge.js`. It keeps the copy anyway, byte-identical,
so `tools/check` has nothing to say about it. It also imports lazily, inside a
`try` — a static import of this file would put the gstatic fetch in the middle
of its module graph, and offline that takes the whole app down. The bridge does
that insulating for the other four for free, because there it is a separate
entry point.

So the copies stay. What changed is that they are now **tracked** rather than
accidental:

```
tools/install              push canonical into every app
tools/install ../tidy-up   or just one
tools/check                fail if any app's copy has drifted
```

Both read [`consumers`](consumers), which holds paths **relative to this repo**,
so they assume the app repos are checked out beside it:

```
projects/
  kidsync/            <- this repo
  behaviour-garden/
  tidy-up/
  learn-letters/
```

On a machine with only some of them cloned, `tools/check` reports the missing
ones rather than pretending everything matches — which is the behaviour you
want, but it does mean a bare clone of this repo alone will report three
misses. Pass explicit paths, or trim `consumers`, if you only want a subset.

`tools/install` also reminds you to bump the `CACHE` constant in any app with a
service worker, because otherwise that app keeps serving the old copy to anyone
who already has it.

`tools/check` is the part that matters. Three copies is fine; three copies where
one was edited in place and nobody noticed is how a fix gets silently lost.

### The one name that makes the bridge shareable

Each app exposes `window.SyncHost` and `bridge.js` finds it. That single agreed
name is why all three can share one identical bridge instead of three near-copies
that drift:

```js
window.SyncHost = {
  game: 'my-game',          // stable room namespace
  initialState() { ... },   // the travelling subset of local state
  merge(a, b) { ... },      // how two of those combine — your rules
  apply(incoming) { ... },  // fold a merged state in, then repaint
  attach(handle) { ... }    // receive the live kidsync instance
};
```

## Adding sync to a game

Run `tools/install ../my-game`, add the two script tags, and expose the contract.

```html
<!-- the app's own scripts first, then the bridge -->
<script src="js/app.js"></script>
<script type="module" src="sync/bridge.js"></script>
```

```js
/* Somewhere in the app's own code. The three functions are the whole job:
   what travels, how two of them combine, and what to do when one arrives. */
window.SyncHost = {
  game: 'phoneme-sounds',                 // stable; namespaces this game's rooms

  initialState() { return subset(S); },   // only what should travel

  merge(local, remote) {                  // your rules — see below
    return {
      stars: Math.max(local.stars ?? 0, remote.stars ?? 0),
      unlocked: [...new Set([...(local.unlocked ?? []), ...(remote.unlocked ?? [])])],
    };
  },

  apply(incoming) {                       // fold it in, then repaint
    Object.assign(S, this.merge(subset(S), incoming));
    save();
    render();
  },

  attach(handle) {                        // keep it; the pairing UI needs it
    sync = handle;
    handle.onStatusChange(renderSyncCard);
  },
};
```

Then build the pairing UI in the app's own idiom — `handle.createRoom()`,
`handle.joinRoom(code)`, `handle.leaveRoom()`, `handle.roomCode`,
`handle.status`. `pair-ui.js` here is a generic one used by `demo.html`; all
three real apps hand-rolled theirs instead, because a foreign modal dropped into
a carefully designed panel looks exactly like what it is.

Three rules for the app code:

- **Hook the app's existing save function**, not thirty call sites. Every one of
  these apps already funnelled every mutation through one `save()`, which is the
  one honest place to notice a change and publish it.
- **Read state from one place**, never a private copy. A remote device can change
  it at any moment.
- **Never repaint mid-activity.** Both PWAs guard this: a question or a running
  timer owns the screen, and a stale number is better than a screen changing
  under a five-year-old.

Change `game:` per project and you're finished.

---

## The `merge` function (read this one)

Without `merge`, the last device to write wins **outright** — and the other
device's progress is gone. A kid earns 10 stars on the tablet, opens the laptop
which still thinks it has 3, and the tablet gets overwritten with 3.

`merge(local, remote)` prevents that by letting you say how to combine. The
pattern for game progress is almost always *"keep the best of both"*:

```js
merge: (local, remote) => ({
  ...remote,
  ...local,
  stars:     Math.max(local.stars ?? 0, remote.stars ?? 0),              // highest wins
  unlocked:  [...new Set([...(local.unlocked ?? []), ...(remote.unlocked ?? [])])], // union
  bestTime:  Math.min(local.bestTime ?? Infinity, remote.bestTime ?? Infinity),     // lowest wins
  volume:    remote.volume ?? local.volume,                              // last-write is fine
})
```

Progress (scores, unlocks, badges) should merge. Preferences (volume, theme)
can just take the newest. If you skip `merge` entirely, you get plain
last-write-wins, which is fine for a game with no progress worth losing.

> **One constraint on `merge`: it must settle.** Merging the same two states
> twice has to give the same answer as merging them once. `Math.max`, `Math.min`,
> and set-union all satisfy this naturally, which is why the examples use them.
> Something like `stars: local.stars + remote.stars` does **not** — the two
> devices would keep re-merging and re-pushing each other's totals forever,
> climbing without end. If you find yourself wanting to *combine* two numbers
> rather than *pick* one, that's the signal to store them as separate per-device
> fields and add them up at render time instead.

---

## Deleting things: the one counter-intuitive part

A merge that protects progress can only ever make values **grow**. `Math.max`
and set-union have no way to express "remove this." That has a consequence worth
understanding up front, because it looks like a bug the first time you hit it:

> Set stars back to 0 on one device, and the other device merges
> `Math.max(10, 0)` → `10` and pushes 10 straight back. The reset undoes itself.

Same for unticking a level: the union re-adds it instantly.

This is the merge working correctly. Protecting a child's progress from being
clobbered and being able to delete that progress are the same operation viewed
from two sides — you cannot have both from one rule. So kidsync splits state
into three kinds, and you decide which each field is:

### 1. Progress → grows, never lost
Stars, unlocks, badges, best times. Merge with `Math.max` / `Math.min` /
set-union. These are genuinely grow-only in a real game: **you never un-unlock a
level.** If unticking something feels wrong, that field probably belongs in
group 2 instead.

### 2. Settings → newest change wins
Sound on/off, theme, difficulty. Anything a user can turn **off**. Give the
group a timestamp and let the most recent change win:

```js
merge: (local, remote) => {
  const keepLocal = (local.settingsAt ?? 0) >= (remote.settingsAt ?? 0);
  return {
    stars:      Math.max(local.stars ?? 0, remote.stars ?? 0),   // group 1
    settings:   keepLocal ? local.settings : remote.settings,     // group 2
    settingsAt: Math.max(local.settingsAt ?? 0, remote.settingsAt ?? 0),
  };
}
```

Then stamp every settings write, or the comparison has nothing to go on:

```js
sync.set({ settings: { ...sync.state.settings, sound: false }, settingsAt: Date.now() });
```

*Caveat:* this leans on device clocks. If one device's clock is badly wrong its
changes will win or lose unfairly. Harmless for a volume toggle; don't build
anything important on it.

### 3. Reset → beats everything
Call `sync.reset(freshState)`, **not** `replace()`. It bumps a reserved
`_epoch` field that overrides the merge entirely on every device, and flushes
immediately rather than waiting out the debounce.

```js
sync.reset({ stars: 0, unlocked: ["forest"] });
```

`_epoch` is managed by kidsync. Don't set it yourself, and don't strip it in a
merge function — if your merge returns a fresh object literal, kidsync carries
the epoch through for you.

### Rooms cannot be deleted from the game

The security rules reject deletes, deliberately: otherwise anyone holding a room
code could wipe the room. `leaveRoom()` stops a device syncing but leaves the
room intact. To actually remove one, use the Firebase console → Realtime
Database → **Data** tab → delete the node by hand.

---

## API

`bridge.js` calls `createSync` for you from what `window.SyncHost` provides, and
hands the result to `SyncHost.attach()`. You only call it directly if you are not
using the bridge — `demo.html` does that.

`createSync({ ... })` — all options:

| Option | Default | What it does |
| --- | --- | --- |
| `firebaseConfig` | — | From `firebase-config.js`. Omit or leave as placeholder → local-only mode. |
| `game` | **required** | Stable name; namespaces rooms so codes never collide across games. |
| `initialState` | `{}` | Used on a device's first ever run. |
| `onChange(state)` | no-op | Fires on load, local `set`, and remote updates. Re-render here. |
| `onStatus(status)` | no-op | `"local"` · `"connecting"` · `"synced"` · `"offline"`. |
| `merge(local, remote)` | `null` | Combine states. See above. Without it: last write wins. |
| `debounceMs` | `400` | Coalesces rapid writes. Leave it unless you have a reason. |
| `codes` | `null` | `{ generate, normalize }` to bring your own room-code format. See below. |

### Bringing your own code format

The default is three words and three digits — `BANJO-COMET-OTTER-472` — chosen
because a five-year-old reads it aloud and somebody else types it: 128 words with
no homophones, nothing that differs only by a doubled letter, nothing that
invites a spelling debate. 128 × 127 × 126 × 1000 is just over two billion
codes, and that entropy is what makes "anyone who knows the code has access"
acceptable.

An app where **one person holds both devices** has a different problem. There is
nobody to read the code to, and five characters you glance at beat three words
you have to say. So pass your own pair:

```js
codes: {
  generate: () => "K7M2P",              // canonical, ready to display
  normalize: (typed) => "K7M2P" || null // canonical, or null if unsalvageable
}
```

Two rules a replacement has to keep. **The entropy argument is yours now** —
anyone holding a code can read and write that room, so say out loud how many
codes your format has and decide whether that is the trade you want.
And **the room key must be at least 16 characters**, because the deployed rules
say `$roomId.length >= 16` and the key is `${game}-${code}`. A short game name
with a short code is a permission-denied that looks like a network fault;
`createRoom` and `joinRoom` now throw with the actual reason instead.

The returned object:

| Member | What it does |
| --- | --- |
| `sync.state` | Current state. **Always read from here.** |
| `sync.set(patch)` | Shallow-merges `patch` into state, saves, syncs. The everyday call. |
| `sync.replace(next)` | Replaces state wholesale. **Not** for resetting — see `reset()`. |
| `sync.reset(next)` | Wipes progress on **every** device. Use for "start over". |
| `sync.flush()` | Writes immediately, skipping the debounce. |
| `sync.roomCode` | Current code, or `null` if unpaired. |
| `sync.status` | Same values as `onStatus`. |
| `sync.createRoom()` | Makes a room, returns the code. |
| `sync.joinRoom(code)` | Returns `{ok: true, code}` or `{ok: false, reason}`. Never throws. |
| `sync.leaveRoom()` | Stops syncing. Local progress is kept. |
| `sync.onStatusChange(fn)` | Subscribe to status. Returns an unsubscribe function. |

One thing worth wiring up in every game, so a debounced write isn't lost when a
kid closes the tab:

```js
addEventListener("pagehide", () => sync.flush());
```

---

## Troubleshooting

### Nothing is syncing

Work down this list; it's ordered by how often each one is the cause.

1. **Open the browser console.** If you see `firebase-config.js still has
   placeholder values`, you never pasted your config. That's the whole problem.
2. **Are both devices actually in the same room?** Tap the pair button on each.
   Both should say *Connected* with the **same** code.
3. **Is the status dot green?** Grey = local-only (no room). Yellow = offline.
   Blue = connecting. Green = synced.
4. **Did you paste the rules?** Console shows `Write rejected: PERMISSION_DENIED`
   → the rules were never published on the database, or the room path is too
   short (see `RULES-EXPLAINED.md`).
5. **Is anonymous sign-in switched on?** Console shows
   `auth/configuration-not-found` → Anonymous sign-in is switched off on the
   project. The rules require a signed-in caller, so every write is refused
   until it is enabled.
6. **Firestore instead of Realtime Database?** The most common wrong turn. Check
   the sidebar says *Realtime Database*.
7. **Is `databaseURL` in your config?** Missing → sync silently no-ops. It is
   absent from the snippet Firebase gives you if the web app was registered
   before the database existed; copy it off the Realtime Database page.
8. **`state` too large?** Console shows a clear error over 32KB. Don't sync
   images or audio — sync which sounds are unlocked, not the sound files.

### A value snaps back after I change it

You lowered a number, unticked a box, or reset progress, and it returned to the
old value within a second. This is the merge, not a bug. Either:

- You used `replace()` where you needed **`reset()`** — `replace()` gets merged
  against the other device and loses. `reset()` bumps the epoch and wins.
- Or the field is in a grow-only group (`Math.max`, set-union) but you want it
  to be toggleable, in which case move it into a timestamped settings group.

Full explanation in [Deleting things](#deleting-things-the-one-counter-intuitive-part).

### A room code got shared too widely

Have the kid tap *Stop sharing on this device*, then get a fresh code. The old
room keeps existing but nothing points at it. To actually delete it: Firebase
console → Realtime Database → **Data** tab → find `rooms/<game>-<code>` → delete
the node.

---

## Cost and limits

Firebase's free (Spark) tier, which is what you'll be on:

- **100 simultaneous connections** — that's 100 devices with the game *open at
  once*, not 100 total users.
- **1 GB stored / 10 GB downloaded per month.** At a 32KB cap per room, you'd
  need ~32,000 active rooms to approach the storage limit.

For a handful of kids' games this is not a limit you will meet. There is no
credit card on the Spark tier, so there is no surprise bill — if you somehow
exceeded it, sync would stop working rather than start charging.

---

## What this deliberately does not do

Being explicit so future-you doesn't go looking for features that aren't here:

- **No accounts, no passwords, no email.** By design — these are kids' games.
- **No per-device permissions.** Anyone with the code can read and write that
  room. Acceptable for game progress; **not** acceptable for anything personal.
  Never sync a child's name, photo, or free-typed text.
- **No history or undo.** Only current state is stored.
- **No conflict resolution beyond `merge`.** Two devices editing the same field
  in the same instant: one wins. For game progress with a sensible `merge`, this
  is invisible in practice.
- **No file or asset sync.** 32KB of state, nothing more.

Anonymous sign-in is already in place, so writes are attributable and wholly
unauthenticated access is refused. It does not make a room private, though —
anyone can sign in anonymously, so the room code remains the only real secret.
A genuine privacy boundary means real accounts, which is a different product
from this one. `RULES-EXPLAINED.md` spells out the trade.
