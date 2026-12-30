// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.
//
// The site's to write and extend: the starter ships it empty.

/** Subscription copy is kept separate from the free editor's UI payload. */
export const billingWords = {
  free: 'Free', solo: 'Solo', pro: 'Pro', soon: 'Checkout is unavailable.',
  retrySession: 'Retry account check',
  refunded: 'Payment refunded. No current paid access is available.',
  refundHistory: 'A refund is recorded. Your current allowance reflects verified paid time.',
  allowanceSince: 'Monthly allowance since',
  firstMonth: 'USD for the first month', firstYear: 'USD for the first year',
  monthly: 'Monthly', yearly: 'Yearly',
  newCustomer: 'Eligible new customers only. Otherwise {regular} for the first month.',
  eligible: 'New-customer offer for your first month only.',
  renewMonthly: 'Automatically renews at {amount} USD every month until canceled.',
  renewYearly: 'Automatically renews at {amount} USD every year until canceled.',
  choose: 'Choose {name} · {period}', signInChoose: 'Sign in for {name} · {period}',
  checking: 'Checking…', refresh: 'Refresh subscription',
  quoteError: 'We could not confirm this price and renewal schedule. Refresh your subscription and review the terms before trying again.',
  unavailable: 'We could not confirm your subscription. Refresh to check again.',
  processing: 'Payment is not confirmed yet. We will check again shortly. You can also refresh your subscription.',
  failed: 'Payment failed. No new paid period was added. Check your billing details.',
  canceled: 'Subscription canceled. No further renewals are scheduled.',
  expired: 'Your subscription has expired.',
  noCurrentPeriod: 'There is no current paid period. Refresh to check your subscription.',
  retry: 'Checkout was not completed. Review the plan and price before trying again.',
  paidThrough: 'Paid through {date}', framesLimit: 'Frames per board: {count}',
  usesPerMonth: 'Monthly saved-project exports', savedProjects: 'Saved projects', copiesPerMonth: 'Monthly copies',
  folders: 'Folders', presets: 'Presets',
} as const;

export const libraryWords = {
  library: 'My projects', name: 'Name for a project, folder or preset', project: 'Project', folder: 'Folder', preset: 'Layout preset',
  localNotice: 'Notes, images and names stay in this browser. Only project IDs, layout counts, folders and usage are stored with your account. Reopen on this device with the same account. Clearing browser data removes local contents.',
  allowance: 'Monthly allowance since', noFolder: 'No folder', choose: 'Choose…', save: 'Save as new project', update: 'Update open project',
  open: 'Open', copy: 'Copy project', copySuffix: '(copy)', export: 'Export saved PDF', deleteProject: 'Delete project',
  createFolder: 'Create folder', deleteFolder: 'Delete folder', createPreset: 'Save layout preset', deletePreset: 'Delete preset', apply: 'Apply layout',
  editing: 'Editing saved project:', close: 'Close and start a free draft', closeConfirm: 'Close this project? Unsaved changes will be lost.',
  freeNotice: 'Up to 6 frames per board. Blank and filled draft PDFs are free, without signing in.', compare: 'Compare saved-project plans',
  paidOnly: 'Saving and reopening projects requires an active Solo or Pro plan.',
  exportNotice: 'Export uses the selected saved version, not unsaved edits. Each saved PDF uses one monthly export. A copy uses one copy and one saved-project slot.',
  slotsFull: 'All saved-project slots are in use. Delete a project to make room.', monthFull: 'A monthly allowance is exhausted. Refresh to check the next allowance.',
  replace: 'Replace this editor and its undo history with the saved project? Save any changes first.',
  confirmDelete: 'Delete this item from your account and this browser? This cannot be undone.',
  saved: 'Saved.', copied: 'Project copied.', exported: 'Saved PDF prepared.', deleted: 'Deleted.',
  errors: {
    unavailable: 'Could not confirm this operation. Refresh before trying again; a request may already have been recorded.',
    invalid_response: 'The service returned an unexpected answer. Refresh to check your projects.',
    session_changed: 'Your account or access changed. Check your session before continuing.',
    subscription_required: 'A current paid subscription is required.', upgrade_required: 'Folders and presets require Pro.',
    missing_or_not_empty: 'This item is missing or the folder is not empty. Move its projects first.',
    missing_replayed_or_limit: 'The item is missing, the operation was already recorded, or a limit was reached. Check the refreshed allowance.',
    limit: 'This plan limit has been reached.', invalid_frames: 'A board can contain at most 6 frames.',
    not_found: 'This project is no longer available to this account.', forbidden: 'Access was denied. Check your account.',
    conflict: 'This project changed in another tab. Reopen the latest version or save your edits as a new project.',
    storage: 'Browser storage is unavailable. Allow local storage before saving.',
    storage_after_save: 'The server recorded the change but this browser could not store it. Check storage and refresh the library before retrying.',
    local_missing: 'The contents are not in this browser. Reopen on the original device and browser profile.',
    different_editor: 'Open this project in the editor where you saved it.',
  },
} as const;

/** Every string the site's code uses, in the primary language. */
const primary = {
 policy:"Privacy Policy",
reading:"Reading image…",
 paper:"Paper",letter:"Letter",a4:"A4", options:"More options",
 board:"Vertical Storyboard Template", page:"Page", shot:"Shot", continues:"See page", continued:"Notes continued", skip:"Skip to content", menu:"Menu", credit:"Built with ShipSite", frames:"Frames", notes:"Shot notes", image:"Add image", replace:"Replace image", remove:"Remove image", move:"Move", earlier:"Move earlier", later:"Move later", undo:"Undo", redo:"Redo", blank:"Download blank PDF", filled:"Download filled PDF", generating:"Preparing PDF…", preview:"Print preview", print:"Print", close:"Close preview", photoError:"Could not read this image. Try another PNG or JPEG.", exportError:"Could not create the PDF. Please try again. Your shots are still here.", ready:"PDF ready", reset:"Start over", faq:"Frequently asked questions", start:"Make a storyboard",
  email:"Reply email", message:"Message", send:"Send message", sending:"Sending…", sent:"Message received. Thank you.", sendError:"Message not saved. Check your email and message and try again.", slowDown:"Too many messages. Please wait a minute and try again.", contact:"Contact the owner",
  // toolStart: "Start",
  // toolErrorTooLarge: "This file is over {limit}. Trim it or pick a smaller one.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
