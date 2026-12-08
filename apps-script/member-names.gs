/**
 * Keeps the Form's "Your name" dropdown in sync with the Members tab.
 *
 * Lives in the Sheet's Apps Script project (Extensions > Apps Script), not on
 * the website. The dropdown lists every member the website shows: rows with a
 * name whose `active` column isn't "no", sorted A–Z.
 *
 * Setup, once: paste this file in, save, pick `setup` in the toolbar and click
 * Run, then allow access. From then on the dropdown updates by itself a few
 * seconds after any change to the Sheet. The Sheet also gets a "Tribe" menu
 * to update it by hand.
 */

const MEMBERS_TAB = "Members";      // tab that holds the members
const QUESTION_TITLE = "Your name"; // exact title of the dropdown question in the Form

// Run once by hand: installs the trigger that runs syncMemberNames on every
// change to the Sheet, then syncs straight away. Safe to run again.
function setup() {
  const ss = SpreadsheetApp.getActive();
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "syncMemberNames")
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("syncMemberNames").forSpreadsheet(ss).onChange().create();
  Logger.log(syncMemberNames());
}

// Adds the "Tribe" menu each time the Sheet is opened.
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Tribe")
    .addItem("Update member names in the Form", "syncMemberNamesFromMenu")
    .addToUi();
}

function syncMemberNamesFromMenu() {
  SpreadsheetApp.getUi().alert(syncMemberNames());
}

// Reads the member names and, if they differ from the dropdown's choices,
// replaces the choices. Returns a one-line summary.
function syncMemberNames() {
  const ss = SpreadsheetApp.getActive();

  const sheet = ss.getSheetByName(MEMBERS_TAB);
  if (!sheet) throw new Error(`There's no tab named "${MEMBERS_TAB}".`);
  const [header, ...rows] = sheet.getDataRange().getDisplayValues();
  const keys = header.map((h) => h.trim().toLowerCase());
  const nameCol = keys.indexOf("name");
  const activeCol = keys.indexOf("active");
  if (nameCol < 0) throw new Error(`The ${MEMBERS_TAB} tab has no "name" column in row 1.`);

  // Same rule as the website: skip empty names and rows with active = "no".
  const names = [...new Set(rows
    .filter((r) => activeCol < 0 || r[activeCol].trim().toLowerCase() !== "no")
    .map((r) => r[nameCol].trim())
    .filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  // A dropdown needs at least one choice; an empty tab is almost certainly a mistake.
  if (!names.length) return "No active members found, so the Form was left as it is.";

  const formUrl = ss.getFormUrl();
  if (!formUrl) throw new Error("This Sheet isn't linked to a Form.");
  const form = FormApp.openByUrl(formUrl);
  const item = form.getItems().find((i) => i.getTitle().trim() === QUESTION_TITLE);
  if (!item) {
    const titles = form.getItems().map((i) => `"${i.getTitle()}"`).join(", ");
    throw new Error(`The Form has no question titled "${QUESTION_TITLE}". Its questions are: ${titles}.`);
  }
  let question;
  switch (item.getType()) {
    case FormApp.ItemType.LIST: question = item.asListItem(); break;                       // dropdown
    case FormApp.ItemType.MULTIPLE_CHOICE: question = item.asMultipleChoiceItem(); break;  // radio buttons
    default: throw new Error(`"${QUESTION_TITLE}" must be a Dropdown question, not ${item.getType()}.`);
  }

  const current = question.getChoices().map((c) => c.getValue());
  if (current.join("\n") === names.join("\n")) return `Already up to date (${names.length} names).`;
  question.setChoiceValues(names);
  return `Updated the "${QUESTION_TITLE}" dropdown: ${names.length} names.`;
}
