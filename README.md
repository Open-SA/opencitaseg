# opencitaseg

Allows quoting ITIL follow-ups and tasks in GLPI changes, problems and tickets with a single click, improving communication and tracking within the timeline.

## Features

### Quoting

- Adds a **Quote** button to every follow-up and task (TicketTask, ChangeTask, ProblemTask) in the timeline of tickets, changes and problems.
- **Quote a selection:** select part of a follow-up or task and a floating **Quote** button appears under it. Only the selected excerpt is quoted, labelled as an excerpt. Lists and tables in the selection keep their structure. Selecting text inside an earlier quote quotes the original item, not the follow-up that contained it.
- Quotes into whatever you are writing: a new follow-up, a new task, or a follow-up or task you are editing.
- Integrates with GLPI's TinyMCE editor. The quote is inserted at the top as a formatted block with the author's name and the original text, and the cursor is left below it.
- Quotes nested inside the quoted item are removed, so quotes do not pile up across a conversation.
- Quotes of tasks use the task colour, so they can be told apart from quotes of follow-ups, in light and dark themes.
- Tasks with no author (created by automatic actions or recurrent tickets) are labelled "Quoting an automatic task".
- **Interactive quotes:** clicking the quote header scrolls to the original item and highlights it.

### Rules

- **One quote per reply.** Adding another quote before saving replaces the previous one. The text you have already written is kept.
- **A reply cannot be only a quote.** You must write your own text below it. This is checked in the browser and enforced on the server.
- A quote of a private follow-up or task makes the reply private.
- Quotes are not offered on solved or closed objects.

### Notifications

- The author of the quoted follow-up or task is notified (see [Notifications](#notifications-1)).

### Translations

- Translated into English, Spanish (Argentina and Spain), French, Brazilian Portuguese and Japanese.
- All button labels and quote headers go through GLPI's translator, so they honour translation overrides (for example those in `files/_locales`).

## Requirements

Each plugin line targets one major version of GLPI. Install the line that matches your GLPI.

| Plugin line | GLPI | Status |
| --- | --- | --- |
| 12.2.x | 12.0.x | Maintained |
| 11.2.x | 11.0.x | Maintained |
| 10.2.x | 10.0.x | Maintenance only, without the newer features |

Quoting a selection is available from **11.2.9** and is being ported to the 12.2.x line.

PHP: the version required by your GLPI release.

## Installation

### From the GLPI Marketplace

Go to **Setup > Plugins > Marketplace**, search for **opencitaseg**, then install and enable it. The Marketplace offers the version that matches your GLPI.

### Manually

1. Download the release for your GLPI version from the [releases page](https://github.com/Open-SA/opencitaseg/releases) (`opencitaseg-<version>.tar.gz`).
2. Extract it into `<GLPI_ROOT>/plugins/` so you get `<GLPI_ROOT>/plugins/opencitaseg/`.
3. Go to **Setup > Plugins**, find **opencitaseg** and click **Install**, then **Enable**.

The release archives already include the Composer dependencies. If you install from a Git clone instead, check out the branch for your GLPI version (`release/11.2.x` or `release/12.2.x`) and run `composer install --no-dev` in the plugin folder.

### Updating

Replace the plugin folder with the new release and click **Update** in **Setup > Plugins**. The update adds any new database columns and keeps your configuration and existing quotes.

## Configuration

Quotes are configured per entity, in the **Follow-up quotes** tab of the entity form:

- **Inherit from parent entity:** takes the settings from the parent entity, up the entity tree. The root entity always defines its own values.
- **Enable quotes:** master switch. When disabled, the Quote button is not shown and quotes are rejected on the server.
- **Enable quotes on tasks:** shows the Quote button on tasks as well as follow-ups.
- **Enable quoting selected text:** shows the floating button when text is selected. Turning it off leaves the regular Quote button working.
- **Quotes private by default:** initial value of the private flag on a new quote. A quote of a private follow-up or task is always private, whatever this setting says.

## Usage

1. Open a ticket, change or problem that has follow-ups or tasks.
2. Click **Quote** next to the follow-up or task you want to answer, or select part of its text and click the floating **Quote** button.
3. The reply panel opens and the editor gets the quote. If you are already writing a new task, or editing a follow-up or task, the quote goes there instead.
4. Write your reply below the quote and save.

## Permissions

The Quote button is added on the client side; every check that matters is done on the server:

- A user can only quote an item they can see (`canViewItem()`), on the same ticket, change or problem they are replying to, and only if they can add a follow-up or task to it.
- The quoted item is validated on the server whether it comes from the button or from a hand-crafted request: it must exist, be a follow-up or task, and belong to the same object.
- An item cannot quote itself.
- A reply that quotes a private item is forced to private on the server, also when editing. A follow-up or task that still contains a quote of a private item cannot be made public.

## Notifications

When a follow-up or task is quoted, its author is notified.

- The notification is registered on install for tickets, changes and problems, under the event **Follow-up or task quoted**, and can be edited or disabled in **Setup > Notifications**.
- Both delivery modes are registered: e-mail and browser notification.
- The message never contains the text of any follow-up or task. It only says who quoted, when, and the title and URL of the object.
- Private items do not trigger a notification. GLPI evaluates the "see private items" right against the active session, so the plugin cannot check it on behalf of the recipient and fails closed.
- No notification is sent when users quote themselves, when the quoted item has no author (for example created by the mail collector or an automatic action), or when a follow-up or task being edited quotes the same item again.

## Security

The threat model (STRIDE) of each line is kept in the `security/` folder of the source repository. Every release is also checked with SonarQube and Psalm taint analysis.

## File structure

```
opencitaseg/
├── hook.php                        # Install/update/uninstall, DB schema and quote hooks
├── setup.php                       # Plugin registration (version, hooks, assets)
├── opencitaseg.xml                 # Marketplace metadata
├── ajax/
│   └── isactive.php                # Per-entity configuration and translated labels for the client
├── front/
│   └── config.form.php             # Entity configuration form submit
├── locales/                        # gettext catalogues (.po / .mo) for the 6 supported languages
├── templates/
│   └── config.html.twig            # Entity configuration tab
├── tools/
│   └── build-js-locales.py         # Builds the JS dictionaries from the .po files
├── src/
│   ├── Cite.php                    # Quote relations (source and target as itemtype + id)
│   ├── CiteNotification.php        # Notification event, recipients and templates
│   └── Config.php                  # Per-entity configuration and inheritance
└── public/
    ├── css/
    │   └── citas.css               # Quote styling, highlight and floating button
    └── js/
        ├── citas.js                # Client-side logic (buttons, selection, TinyMCE, scrolling)
        └── locales/                # Fallback JS dictionaries, used if the server labels are not available
```

## License

This plugin is distributed under the GNU General Public License v2.0 or later (GPLv2+).

## Author

Open-SA https://github.com/Open-SA
