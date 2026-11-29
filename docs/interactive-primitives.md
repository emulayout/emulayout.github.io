# Internal interactive UI primitives

The app owns a small set of Svelte components for common interactive behavior. These components
provide semantics, keyboard handling, focus management, and dismissal behavior while consumers
retain domain-specific markup and styling.

## Primitive map

- `AccordionSection.svelte` owns accordion triggers, expanded state semantics, panel relationships,
  active indicators, and optional reset actions.
- `DropdownMenu.svelte` owns menu-button relationships, initial item focus, Arrow/Home/End
  navigation, Escape focus restoration, focus-out dismissal, and outside-pointer dismissal.
- `Listbox.svelte` owns option semantics, stable active-descendant ids, pointer highlighting,
  scrolling, and the focusable select-only listbox keyboard model. `onSelect` receives the
  originating mouse or keyboard event so consumers can honor modified activation, such as Quick
  Find opening a layout in a new tab on Cmd/Ctrl.
- `Tabs.svelte` owns tablist semantics, roving focus, automatic activation, panel relationships, and
  Arrow/Home/End navigation.
- `SegmentedControl.svelte` owns mutually exclusive radiogroup semantics and roving focus for
  presentation or analyzer choices that do not reveal a tabpanel.
- `ToggleSwitch.svelte` provides the shared labeled switch semantics, focus treatment, and visual
  state for independent boolean display options.
- `ModalShell.svelte` owns dialog semantics, focus trapping and restoration, Escape/backdrop
  dismissal (with topmost-modal stacking so Escape closes only the active modal), ref-counted body
  scroll locking, ordinary targeted initial focus, and portal placement. Targeted modal focus waits
  for mounted controls. Keyboard, pointer, or `focusin` interaction inside the dialog cancels that
  pending focus, as do closing the dialog or replacing the focus request. Targeted modal focus must
  not use the temporary filter-jump highlight. `ModalHeader.svelte` provides the shared
  title and close-button chrome, omitting the header divider by default (consumers may opt in with
  `divider={true}`).
- `Tooltip.svelte` and `HoverPopup.svelte` own focus/hover disclosure, tooltip description linkage,
  Escape dismissal, and body portal placement. Help triggers normally follow the global hint
  preference; a consumer may keep essential interaction guidance available with `alwaysVisible`.

`portalToBody.ts`, `listboxNavigation.ts`, `segmentedControl.ts`, `tabs.ts`, and
`modalScrollLock.ts` contain small reusable behavior helpers used by these components.

Fixed popups and floating windows use the visible viewport rather than assuming the layout viewport
is fully unobscured. `visibleViewport.ts` centralizes `VisualViewport` bounds and change listeners,
with `window` dimensions as a fallback. Fixed surfaces should also use dynamic viewport units for
their CSS size limits so Safari browser chrome and software keyboards do not cover their content.

## Listbox focus models

Editable comboboxes keep DOM focus in their text input and point `aria-activedescendant` at the
active `Listbox` option. Their options are pointer-selectable but not separate Tab stops. Arrow Up
and Arrow Down change the active result; Home and End retain their native text-caret behavior.
The active option must have a visible focus treatment distinct from selection, including when the
active option is already selected.

Select-only popups focus the listbox itself. In that mode, Arrow Up/Down, Home, and End move the
active option, Enter or Space selects it, and Escape closes the popup and restores its trigger.

Do not place an independently focusable control inside a `role="option"`. Render the option itself
as the interactive element using the props supplied by `Listbox`.

## Tabs and segmented controls

Use `Tabs` only when choices reveal or replace a tabpanel. Each option must identify its controlled
panel. Tabs use automatic activation: moving focus with an arrow also selects the destination tab.

Use `SegmentedControl` for mutually exclusive settings that change presentation or select a mode
without a tabpanel. It uses radiogroup/radio semantics. Both primitives leave the selected option as
the sole Tab stop and fall back to the first option if persisted runtime state is invalid.
`AnalyzerTabs` and `KeyboardGeometryTabs` are toolbar-styled consumers.

The Settings modal uses `Tabs` to switch among its Display settings, Import views, and Export views
panels. Each tab owns one persistent panel id so arrow-key navigation and ARIA relationships remain
consistent as the panel content changes. A successful view import resets the import form, restores
focus to the backup text field, and announces completion in a short-lived polite-status snackbar.
The layout creator backup gear opens a smaller modal built from the same shared import/export panels
and selection list. Its tabs are Export layouts and Import layouts; it opens on Export, restores
focus to the gear on close, and uses the same post-import focus and snackbar behavior.

The layout detail page uses `Tabs` for its Typing practice, Layout test area, Layout feel, and Stats
panels. Its canonical `tab` query parameter owns the selected value across direct links, reloads,
clicks, and automatic keyboard activation; Typing practice is the fallback for missing or invalid
values. The panels use layout-specific ids so their tab relationships remain unique for every route.
When help hints are on, Layout feel paints a decorative `?` on its tab and uses the tab’s `title`
for the short explanation; do not put a focusable `Tooltip` button inside the tablist.

The layout creator uses the same `Tabs` primitive as the index layout-view bar: an unsaved canvas
tab, labeled with the draft name, plus a tab for each saved layout. Saved tabs reuse the view-tab
delete pattern: a pointer X and Delete/Backspace open a confirmation modal. When saved layouts
exist, a `+ New layout` button sits outside the tablist on the far side of that bar. Those tabs
reveal the creator canvas rather than detail sections. Inside that canvas, Edit and Preview reuse
the layout-detail section tabs (Typing practice, Layout test area, Layout feel) without a Stats
tab. Their selection uses the same shareable `tab` query as layout detail pages. See
[`layout-creator.md`](./layout-creator.md).
Switching saved layouts or starting a new canvas while the current layout has unsaved content opens
a `ModalShell` confirmation. Cancel restores focus to the still-selected tab. Confirming a saved tab
discards the draft and focuses that tab. Confirming a new canvas focuses Layout name. Preview/Edit
and detail-tab changes are view state and do not trigger this confirmation.

Typing practice uses `ModalShell` and `ModalHeader` for Practice lesson settings. Layout feel reuses
that same modal; saving keeps the current detail tab (`feel` or `practice`) while writing `text` /
`special` / `words` / `remap` and persisting those choices. An Adjust by type disclosure
reveals labeled native range inputs for relative Magic, Adaptive, and Chiral weights. Layouts with
a Repeat key also show a Repeat weight.
These are staged with the other lesson settings and retain their values when collapsed.
The lesson form body scrolls within a viewport-bounded panel while its action footer remains visible.
The shared Tabs primitive separates Test source (including word count/custom text), Special mappings,
and Test style. Layout feel omits Test style. Each opening starts on Test source; switching tabs
preserves staged edits. Special mappings explains its unavailability for custom text or layouts without
remappings. Save, Cancel, and Reset apply across all tabs, and tab selection is not persisted.
Lesson settings and prefilled text are captured once per opening; late catalog or lesson updates
must not reset staged edits or the selected tab. Deferred custom-text focus is cancelled when its
panel is left and yields when focus has moved to another control.
The clickable word-bank credit opens Test source with the Word bank selector focused; dismissal
restores focus to that credit. The settings control opens the modal with the
current lesson; Cancel, the header close button, Escape, and backdrop dismissal restore focus to
that control. Typing practice adds a staged Test style segmented control with Colemak Club and
Monkeytype choices to the modal; Layout feel omits it. Saving persists that choice and replaces
the prompt via the route's shareable lesson query, while dismissal discards its draft value.

The reusable input-layout control also uses `ModalShell` and `ModalHeader`. Its base-layout field
uses the shared `TextAutocomplete` listbox over built-in input presets and the lazily loaded catalog. The keyboard editor
owns arrow-key navigation among its text fields: Left and Right cross row boundaries, Up and Down
select the nearest key in the adjacent row, and entering one printable key advances to the next
field. The modal validates a unique effective source-key map before Save and restores focus to its
trigger on every dismissal path.

The layout creator replaces the practice keyboard preview with that same key editor, plus the
base-layout autocomplete and keyboard-geometry control, in the keyboard slot. It hides QWERTY
placeholders and does not require unique assigned values, so a draft may keep any number of
letters, including repeats. Empty slots are dropped from the live draft. The editor still
receives the workspace option presentation (next-key, home-key coloring, special-key feedback,
swap paths, and unreachable slashes). **Edit** under the creator summary card unlocks the key editor
and focuses the first editable key. **Lock** returns the form to view-only and stays hidden until
the layout has been saved. **Save** appears on an unsaved canvas, and **Save changes** on a saved
layout, only while the draft has unsaved changes.

The creator's **Import** button beside Base layout opens a `ModalShell` with a multiline key-grid
field. The field receives initial focus. Import applies the parsed grid to the creator draft,
closes the modal, and restores focus to the trigger; Cancel, Close, Escape, and backdrop dismissal
make no changes and restore the same focus. Grid parsing stays in `keyboardInputConfig.ts`, not in
the modal or editor component.
The import-format radio group adds Spark schema/1 alongside Key rows. Each format retains its
own text while switching; every opening resets to empty Key rows. Spark JSON validation and
omission notices appear before applying, with Import disabled for invalid payloads. Parsing
and conversion reuse `aklTryImport.ts`. The panel is viewport-bounded with a scrolling body
and visible action footer.

Opening a creator share link uses `ModalShell` and `ModalHeader` for a **Shared layout** review.
Layout name receives initial focus and is the only editable payload field. The keyboard uses the
presentation preview, and `InputMappingsPanel`'s read-only mode renders mapping text without
checkboxes or mutation callbacks. Cancel, Close, Escape, and backdrop dismissal discard the offer;
Save creates a new browser-local layout and closes the modal.

`TextAutocomplete` owns the shared string combobox, listbox, loading, clear, focus, and keyboard
behavior. `LayoutAutocomplete` and `AuthorAutocomplete` are domain adapters that supply their
option data, copy, and selection policy rather than forking that interaction code.

`LayoutAutocomplete` exposes its listbox affordance with a focusable trailing chevron. Its first
focus stays closed, typing opens ranked search matches, and the chevron toggles a default
alphabetical list with the committed selection first. Refocusing after leaving the field also opens
that default list. Consumers may place known catalog layouts before the alphabetical remainder;
the creator Base layout field uses this to keep QWERTY readily available. The input configuration field pins its built-in QWERTY presets. Selection closes the list but
retains input focus. Escape or leaving the field without a catalog pick restores the committed
layout name. Consumers that supply
`onClear` get a separate trailing clear button; clearing retains focus with the list closed. Its
optional loading state renders an accessible spinner in the trailing field controls without adding
content below the field or changing the consumer's layout.

`AuthorAutocomplete` uses that same combobox, chevron, clear, and loading pattern over catalog
author names. Typing or choosing a listed name commits it, and a name that is not in the catalog
stays as freeform text on blur and Enter. Escape restores the value from when the field was
focused. The layout creator Preview presents the author as plain text, including when it matches a
catalog author.

## Invariants

- Interactive consumers pass state down and receive changes through callbacks; primitives do not
  mutate domain state directly.
- Escape restores focus to the disclosure trigger when the interaction stays within the same UI
  flow.
- Editable inputs keep native text-editing keys unless the associated ARIA pattern explicitly owns
  them.
- Visible labels and accessible names use the same sentence-case wording unless assistive
  technology needs extra context.
- The results-toolbar keyboard-geometry choice uses `SegmentedControl`; its arrow-key and roving
  focus behavior follow the same contract as other segmented controls.
- Consumer-specific styles remain scoped under a local wrapper when a class is applied inside a
  child primitive.
- Portal-positioned surfaces stay within the visible viewport and reposition when that viewport
  resizes or scrolls independently of the document.
- Add focused unit coverage for extracted behavior helpers and Playwright coverage for rendered
  keyboard/focus behavior.

`FingerAssignmentOption` uses `ToggleSwitch` for the finger-color preference in
read-only Practice, Test, and Feel keyboards. It retains the shared switch and Space-key semantics;
it does not introduce a new primitive or change keyboard-editing interactions.

The input configuration modal uses TextAutocomplete directly to combine built-in input presets
with catalog names. Its selectedFirst=false option keeps preferredOptions ahead of the committed
selection in the default list; other consumers retain selected-first ordering. Search ranking,
keyboard behavior, focus ownership and ARIA contracts are unchanged.
