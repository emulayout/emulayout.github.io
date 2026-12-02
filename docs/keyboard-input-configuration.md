# Keyboard input configuration

This document defines the reusable input-keyboard layer used to simulate a target layout when the
browser is receiving keys from a non-QWERTY operating-system or firmware layout. Typing practice,
the detail Layout test area, and catalog-card test areas share the same consumer model. Layout feel
uses the same saved known layout, but only to remap planned target keystrokes onto familiar labels;
its typing field is identity input and does not live-resolve into the practiced layout. The
configuration deliberately sits below those features so every test surface uses one preference.

## Terminology and product model

Creator key configuration may also carry an explicit `hand` (`l` or `r`) on a physical slot,
independently of thumb placement. Spark imports preserve this assignment for native chirals;
editing the slot's character preserves its hand. Without an explicit hand, main-grid columns
0–4 are left-handed and later columns right-handed. The compact creator key codec uses `L`/`R`
flags for these assignments; lowercase thumb flags retain their existing meaning.

- The **input layout** is the layout the browser reports through `KeyboardEvent.key`, such as
  Gallium.
- The **target layout** is the layout being tested or practiced, such as Vylet.
- A configured input key maps its emitted character to a physical main-grid slot or to a thumb hand
  and ordinal. The target character at the corresponding position becomes the base output sent to
  the existing Adaptive, Magic, Chiral, and Repeat resolver.
- QWERTY with Row-staggered geometry is the initial input profile. It preserves the emulator's former
  physical-QWERTY behavior while making that assumption explicit and editable.
- The configuration is global and persists across routes and reloads. Typing practice, the detail
  Layout test area, and index-card test areas all apply it as source-to-target translation. Layout
  feel reads the same profile to build a target-to-known character map and identity input maps.
- The index page places the shared input-layout trigger beside the top-level Settings control. Below
  the small-screen breakpoint, it keeps only the keyboard icon visible and exposes the full label
  in a tooltip on hover or keyboard focus.

The configuration modal offers two setup paths:

An always-visible header hint explains that the input profile tells Emulayout which characters the
physical keyboard sends so typing practice and layout test areas can translate them to the target
layout. A hints toggle beside Close changes the same persisted global help preference as the app
bar immediately, even if the input-profile draft is later cancelled. Field hints explain ANSI/ISO
hardware and the Preserve positions / Shift to fit choices.

1. Choose a built-in QWERTY preset or known catalog layout in the Base layout autocomplete. This replaces the draft values
   and thumb metadata with that layout while retaining the complete QWERTY-sized
   main-grid topology. Standard slots the imported layout does not define remain visible but inert;
   the source layout has no opinion about those keys or physical geometry. Selecting a base preserves the hardware geometry already selected in the modal.
2. Edit any key after choosing a base. Every effective value must be unique.

An untouched selected base names the shared trigger. Editing any key marks the configuration as
modified, so every trigger reads `Input layout: Custom` while the selected base remains visible in
the modal as provenance. Reselecting a base or Reset clears that modified state.

The base layout is optional. The modal initially focuses its autocomplete without opening the
listbox. Typing opens ranked matches, the chevron explicitly toggles an alphabetical list, and a
later refocus opens that default list. Selecting an option keeps focus in the field while closing
the list. The clear control removes the base provenance and empties every explicit value without
changing the keyboard shape; the QWERTY placeholders then remain the effective defaults.
Reset restores the modal draft to the complete Row-staggered QWERTY default. Like other draft edits,
the reset does not replace the persisted input profile until Save is selected.

Keyboard geometry is currently `Row-staggered` or `Ortholinear`, matching the index toolbar
language. In this modal the choice describes the user's physical hardware, independently of
the global display preference. Selecting a catalog base preserves that hardware choice. Ortholinear uses aligned split geometry: each row is a
five-key left half, a straight center seam, and a right half that grows only to the right, so extra
keys never shift the columns or the gap. Row-staggered keeps ANSI row offsets. Thumb keys follow the
presentation keyboard: column-stagger thumbs sit under each hand's index column with empty slots
between them; row-stagger thumbs sit between their hand's bottom-row index keys, leaving a
spacebar-sized gap.

## Physical topology and fitting

Ortholinear input uses authored grid positions and thumb hand/ordinal matching. ANSI/ISO
controls, fitting policies, extra ISO key placement, and the missing-ANSI-keys hint do not apply.
Older ortholinear saves with ANSI/ISO preferences ignore those preferences at runtime.
Switching from ISO hardware to Ortholinear removes the extra ISO input slot; returning to
Row-staggered selects ANSI. Base-layout selection does not change hardware geometry.

The modal link includes the hardware variant for Row-staggered input, for example
**Input layout: QWERTY (ANSI)** or **Input layout: Custom (ISO)**. Ortholinear input has no
parenthetical suffix. The visible label, accessible name and compact-screen tooltip agree.
Existing persisted geometry IDs remain unchanged; only their public names change.

For Row-staggered hardware, Input layout also owns **Keyboard topology** (ANSI or ISO) and, on ANSI hardware,
**ISO layouts on ANSI hardware** (Preserve positions or Shift to fit). These settings are
independent of the base layout and the global keyboard display preference. Selecting a
base maps verified catalog coordinates into the currently selected hardware before populating
the editor. Changing hardware preserves shared assignments; switching to ANSI removes the extra
ISO assignment. Selecting a base again reseeds it for the selected hardware.

Preserve positions is the default. Shared physical identities remain aligned. ISO's extra key
has no ANSI counterpart, so the preview slashes it and explains the mismatch; clicking or activating
that crossed-out key opens the Input layout modal directly on Keyboard topology (while non-topology
unreachable keys remain non-interactive). Shift to fit maps
that extra key onto ANSI's Z position and moves the remaining bottom row one key right. A full
row's last key becomes unavailable; it never wraps or overwrites another key. Both policies
apply through the same input translation used by Practice, Layout test area, catalog-card
input, and Layout feel. Practice next-key guidance excludes unavailable keys. Generated
lessons use the existing reachability filter; custom lessons remain unchanged.

ISO hardware retains all shared ANSI identities and adds an independent extra key. Its field
appears first on the bottom row and accepts the character emitted by that key.
The built-in **QWERTY UK** input preset supplies backslash/pipe on the extra key,
hash/tilde on the other backslash position, and apostrophe/at-sign on Quote.
QWERTY and QWERTY UK are input-only presets available independently of AKL catalog loading.
They do not add Discover entries, detail pages or analyzer data.

Switching unmodified QWERTY to ISO selects QWERTY UK automatically. Switching an unmodified
QWERTY preset away from ISO restores QWERTY. Other bases and Custom mappings are preserved.
Explicitly selecting QWERTY on ISO keeps the US mapping, with the extra key empty. On ISO,
the default picker list pins QWERTY UK first and QWERTY second, even when another base is selected.
On other hardware that order is reversed. Searching still ranks matching names normally.
Older saved implicit UK defaults are recognized as QWERTY UK without rewriting custom maps.
Regional shifted aliases persist per input key; editing a value clears its preset shifted alias.

Geometry, topology and the ANSI fitting policy share one equal-width row above the full-width
Base layout field. Visible controls expand when a control is hidden; narrow screens stack them.
The old extra-key helper paragraph is removed.
Existing unique-value and shifted-alias validation still applies. An unused extra key stays blank and cannot produce target text.
On ANSI target layouts it remains unused, without shifting shared keys.

`keyboardTopology.ts` separates three extension points:

- Topology definitions provide stable physical IDs, input-storage slots and display coordinates.
  Storage slots do not imply display order: ISO's extra key has its own slot.
- Layout adapters map authored slots to physical IDs. Runtime `LayoutData.physicalTopology`
  carries this correspondence without changing catalog coordinates, finger assignments, Spark
  source or analyzer inputs.
- Pair-specific fit policies map physical IDs between topologies. Unsupported pairs preserve
  their identities; they do not silently apply the ISO-to-ANSI shift.

The source catalog has no explicit topology metadata. Catalog sync publishes a
`keyboardTopology` extension alongside finger assignments. `catalogKeyboardTopologies.ts`
owns the shared inference and validation rule; it does not maintain layout-name exceptions.
Offset coordinates (`offset-v1`) require both structure—upper rows start after column 0, all
eight offset home-row resting positions (`1,1`–`1,4` and `1,7`–`1,10`) are present, ISO has a
bottom-row column 0 key, and all main-row positions fit the supported physical keys—and either a
matching terminal `ANSI`/`ISO`/`ISOMTR` name marker or canonical offset home-row finger assignments
(`1,1`–`1,4` `LP`–`LI` and `1,7`–`1,10` `RI`–`RP`). Intentional holes on the top, inner-index, and
bottom rows, along with extended punctuation positions, remain intact. Names alone and coordinates
alone are insufficient; pinkyless grids (`LR` at `1,1`), `stand-iso`, and unmarked ortholinear
layouts retain their authored positions.

The versioned metadata identifies `offset-v1` and ANSI or ISO. The client validates it against
the coordinates and resolves physical keys without changing source/analyzer positions or fingers.
Old catalogs without metadata use the same inference rule, so deploying the client fix does not
depend on catalog regeneration. Present but invalid/unknown metadata falls back to the original
grid rather than guessing. Character substitutions, new layout names with the marker, and
supported punctuation/hole variations require no per-layout maintenance. A new coordinate
convention still requires an explicit rule; sparse or ambiguously labeled layouts are not guessed.
Future source topology metadata can replace inference at the sync boundary.

Compact row-staggered card previews also use the layout adapter’s physical columns, retaining
authored slot IDs. This removes catalog coordinate padding without collapsing intentional gaps;
ISO’s extra bottom-row key sits before the standard Z position. Ortholinear views retain the
authored grid.

The preview projects positions from the same resolver, retaining authored slot IDs for colors,
feedback and swap paths. Home highlights follow the projected physical columns. Finger colors
remain authored even when Shift to fit changes the fingers a user would actually use.
The layout's generic grid and multiple-thumb correspondence remain supported.

## Key editor interaction

Each key is a single-line selectable text field. Typing a printable key replaces its value and
moves focus to the next key. Backspace or Delete clears the current key without moving focus.
Every standard main-grid slot is always rendered. A slot omitted by an imported base stays blank
and inert until the user assigns it. A user-cleared mapped key resolves through the QWERTY
character for that slot; explicit values override those placeholders. Clear selected layout and
Reset remove imported inert state and restore the documented QWERTY fallback model.

- Arrow Left and Arrow Right move through the flattened visual order. Right at a row's final key
  moves to the first key of the next row; Left at a row's first key moves to the final key of the
  previous row.
- Arrow Up and Arrow Down move to the same visual index in the adjacent row, clamping to its final
  key when that row is shorter.
- Tab and Shift+Tab keep their native form-navigation behavior.
- Thumb keys are ordinary editable fields in their own row. Their persisted left/right hand and
  within-hand order are part of physical identity. At least one slot per hand is always retained,
  even when the chosen base has no thumbs, so a saved input profile can later be used against a
  thumb-key target layout. The QWERTY default leaves both thumb slots empty and inert. Users must
  explicitly assign ordinary real-key values to simulate thumb presses; modifier keys are never
  assigned automatically. Empty thumb slots are optional; nonempty values remain unique.

The editor blocks Save when two effective values are the same, including a collision between an
explicit value and another slot's QWERTY placeholder. Validation also reserves the browser-emitted
shifted alias for each letter and standard punctuation key, so configurations such as explicit `:`
beside `;` cannot compile an ambiguous `KeyboardEvent.key`. Every field participating in a
collision is marked invalid and receives a border using the dedicated
`--keyboard-input-validation-error` theme variable. A non-blocking hint lists characters from the
editor's standard ANSI set that are absent from the effective mapping. Missing ANSI characters do
not prevent Save because specialized input layouts may intentionally use a different character
set. Catalog layout data is loaded only when the modal opens; an ordinary direct detail visit does
not fetch the aggregate catalog merely because the control exists.

## Persisted data

`src/lib/keyboardInputConfig.ts` owns the versioned `keyboardInputConfig` local-storage document.
The stored model contains:

- the base layout name as provenance for the autocomplete and, while untouched, the trigger label;
- whether a key has been edited since that base was selected;
- the two-value keyboard geometry choice (stored under the existing `keyboardType` field);
- hardware topology and missing-key policy (missing fields default to ANSI/preserve);
- optional per-key shifted input aliases (version 5; versions 1–4 remain readable);
- key values keyed by stable `row,column` slots;
- an optional inert marker for standard slots omitted by an imported base;
- optional left/right thumb-hand identity.

Parsing rejects unknown versions, malformed slots, duplicate effective values, and invalid thumb
metadata, then falls back to QWERTY. It restores missing standard main-grid slots and per-hand thumb
placeholders in older saved profiles. Version 2 adds the inert marker; version 3 adds the base
modified marker. Version-1 blank keys retain their former QWERTY fallback meaning during migration.
Components edit cloned drafts; only Save replaces the shared state in
`keyboardInputStore.svelte.ts` and writes local storage.

## Runtime translation

`withKeyboardInputConfig` compiles a saved input profile into the existing `LayoutTestKeyMaps`
boundary:

1. Ignore inert imported omissions. Resolve every other input slot's explicit value, falling back
   to its QWERTY placeholder, and match `KeyboardEvent.key` to that effective input key.
2. For main-grid keys, resolve physical identities through the topology adapter when available,
   otherwise preserve the existing row/column correspondence. Find target output from the structured
   display rows by `createLayoutTestKeyMaps`. The slot-indexed map preserves sparse holes, extended
   columns, target angle transformations, and shifted output.
3. For each nonempty thumb assignment, match its ordinary real-key value by left/right hand and
   within-hand order to the target layout's thumb keys. Empty thumb slots emit nothing.
4. Pass the resulting target base output to `resolveLayoutInput`, where Adaptive, Magic, Chiral,
   and Repeat behavior proceeds unchanged.

Shifted source letters and standard punctuation are compiled alongside their shifted target output.
Control, Command/Meta, and Alt/Option are never treated as thumb keys; modified browser and
application shortcuts pass through the emulator.

Typing practice has one explicit exception to the saved thumb assignments: its optional Simulate
thumb keys mode omits them from `inputKeyMap` and resolves Space against the target layout's thumb
outputs using the next required lesson text.

An explicitly defined native Space chiral takes precedence over simulated thumb selection in
Typing practice, including its disabled/literal state. Physical input-layout translation still
runs first. Resolved Space output advances a completed practice word; a letter emitted by Space
does not. Free typing also resolves Space, and practice retains emitted history across word
advancement so Space can supply context to the next chiral key.

Layout feel has the same Simulate thumb keys switch;
while enabled, planned thumb keystrokes (except space) show as `_` in the remapped prompt, and Space
inserts that marker for the next planned thumb key. Literal remapped letters for those thumb slots
are not accepted. With Simulate off, Feel soft-locks any practiced-layout character that has no
configured input-layout mapping, and both Typing practice and Feel exclude those characters from
random lessons. Unmapped keycaps show a red slash and a hover hint (thumbs also recommend Simulate
thumb keys). Other test surfaces always use the saved assignments.

Shared reachability helpers live in `src/lib/layoutKeyReachability.ts`.

The optional `inputKeyMap` on `LayoutTestKeyMaps` is the adoption seam. Existing consumers continue
to resolve `KeyboardEvent.code`; a consumer opts in by wrapping its ordinary target maps with
`withKeyboardInputConfig`. This keeps the shared DOM input component and contextual engine free of
route- or feature-specific preference imports.

## Code map

- Pure model, validation, navigation, and persistence codec: `src/lib/keyboardInputConfig.ts`
- Shared rune state and local-storage writes: `src/lib/keyboardInputStore.svelte.ts`
- Runtime target-map compiler: `src/lib/layoutTestEmulator.ts`
- Reusable modal trigger: `src/lib/components/KeyboardInputConfigControl.svelte`
- Catalog-backed modal: `src/lib/components/KeyboardInputConfigModal.svelte`
- Per-key editor and focus navigation: `src/lib/components/KeyboardInputEditor.svelte`.
  Optional presentation props (`feedback`, `swapPaths`, `highlightedKeys`, `unreachableKeys`,
  `highlightHomeKeys`) apply the same workspace option visuals as the practice preview.
- Consumers: `src/lib/components/LayoutTypingPractice.svelte`,
  `src/lib/components/LayoutFeel.svelte`, `src/lib/components/LayoutExpandedView.svelte`,
  `src/lib/components/LayoutCard.svelte`
- Feel remap helpers: `src/lib/layoutFeel.ts` (`buildFeelCharMap`, `buildFeelInputKeyMaps`)
- Input reachability and random-word filtering: `src/lib/layoutKeyReachability.ts`
- Pure coverage: `tests/keyboardInputConfig.test.ts`, `tests/layoutTestEmulator.test.ts`
- Browser coverage: `tests/e2e/layout-detail-input-layout.e2e.ts`

## Invariants

- There is one global saved input profile, not one copy per test surface or target layout.
- Input-layout translation happens before target-layout contextual behavior.
- Main-grid identity is row/column; thumb identity is hand plus within-hand order.
- Every configuration retains the full standard QWERTY main-grid topology; sparse bases mark
  unspecified standard slots inert and never remove their physical key fields.
- Home-key presentation always means the traditional eight resting keys: row 1, columns 0–3 and
  6–9. Extended columns are never home keys.
- Every configuration retains visible left- and right-thumb slots. The default mappings are empty
  and inert, and only explicitly assigned ordinary keys can produce target thumb outputs.
- Selecting a base replaces the entire draft. Editing afterward preserves its base name as
  provenance but labels the shared controls `Custom`.
- Draft changes do not affect typing until Save.
- Catalog loading is modal-triggered and remains lazy on direct detail visits.
- Consumers that have not opted in preserve their current `KeyboardEvent.code` behavior.
- Layout feel must keep identity input maps. Compiling Feel through `withKeyboardInputConfig` would
  live-resolve known keys into the practiced layout and break the remapped prompt.
