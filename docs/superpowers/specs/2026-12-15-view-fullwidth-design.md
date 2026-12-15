# Full-width view mode (popup and manager)

Status: DRAFT, awaiting approval. Date: 2026-12-15. Small change. Branch: `bugfix-1-6-1`.

## Intent
- Read a long snippet (or rendered rich/Markdown/table) full-width without entering edit mode.
- Works in the toolbar popup and the manager. The popup cannot grow, so this is its only "maximize".

## Today (1.6.1)
- Full-width (`body.focus-edit`, `ui.focus`) is tied to edit mode: list, header and footer hidden (`popup.js:219`).
- `maxBtn` (overlay, bottom-right of the text area) shows only in the manager while editing. It resizes the window (`lib/window-size.js`), not the pane.
- Leaving edit mode restores the window (`popup.js:220`).

## Decisions (user, 2026-12-15)
1. **View-mode button = pane only.** Never resizes the window. Same in popup and manager.
2. **Save/Cancel from an edit that began in full-width view returns to full-width view.**
3. **Edit started from the list keeps today's behaviour:** auto full-width while editing, back to the list on Save/Cancel.
4. **O1 = B: one physical button (`maxBtn`), meaning depends on mode.**
   - View mode (popup + manager): toggles list view <-> full-width view.
   - Edit mode (manager only): toggles full-width <-> window maximize (today's behaviour).
   - Edit mode in the popup: no button (no window to resize).
5. **O2:** `fullView` does not persist across popup reopen.

## Behaviour
- View mode, snippet selected: `maxBtn` shown. Click: enter full-width view (footer = view-mode buttons: Copy, Copy as code, Edit). Click again, or Esc: back to list.
- Edit from full-width view: stays full-width. Manager: `maxBtn` now toggles window maximize; popup: button hidden. Save/Cancel: back to full-width view; window restored if maximized.
- Edit from list: unchanged (decision 3).
- Esc in view mode leaves full-width immediately (no unsaved state).
- Tooltip/aria-label follow the mode: "Full width" / "Back to list" in view; "Maximize window" / "Restore size" in edit. New i18n keys needed in all 11 locales (machine-translated, short).

## Model
- New flag `ui.fullView` (view-mode choice, survives edit end), separate from `ui.focus` (full-width because editing from the list).
- Pane is full-width when `fullView || focus`. CSS class `focus-edit` follows that.
- Window restore (`popup.js:220`) triggers when editing ends, not when full-width ends.
- Selection cannot change while the list is hidden. Deleting the snippet or closing clears `fullView`.

## Non-goals
- No window resize from view mode.
- No popup -> manager text hand-over (stays parked in the 1.5 doc).

## Testing
- Unit: pure ui-state function (view/edit x fullView x from-list x manager/popup) -> focus class, `maxBtn` visibility and action, restore trigger.
- Manual: popup and manager; view -> full -> Edit -> maximize -> Save/Cancel -> still full-width, window restored; Esc; list-started edit unchanged.
