# The Haunted Switchboard

An installable Kiro Crew app for coworking. See what is due, raise a blocker, and find a teammate with the right skill and a few minutes free. The ghost marks an open ask, the cable lights when someone accepts, and the next step lands on the task.

## Install in Kiro Crew

1. Use Kiro Crew 0.14.1 or later. The machine running the Crew Gateway needs Node.js 22.18 or later on its PATH.
2. Open Crew's Apps area and choose **Install from local path**. Select the extracted `haunted-switchboard-0.1.0` folder that contains `app.json`. For a remote Crew, put the folder on the Gateway machine.
3. Review the app's requested access, approve trust for Haunted Switchboard in Crew, and enable it. Open **Haunted Switchboard** in the sidebar.

You can also run `kirocrew app install <path-to-folder>` on the Gateway host, then enable it from Apps.

If Crew on Windows reports `Access is denied` while copying the app files, retry the install. The second attempt succeeded in the Windows verification run.

## Use the board

The app opens under your Crew identity and adds you to the board the first time you open it. Teammates open the same app on the same Shared Crew Gateway. Each Gateway has its own board. Due times use Asia/Kolkata.

- Add a task and choose **Ask for a hand**. Pick a skill, time needed, and a whole-room or named-person audience.
- On another Crew account, choose an offered skill and **Available for 15 minutes**. **Focus** clears availability. The requester can invite an eligible helper.
- The helper accepts or declines. After acceptance, the requester records a next step. A direct ask and its next step appear only to the author and recipient in the board.
- Reload or reopen the app to see saved work. The board checks for updates about every four seconds while it is open.

The app stores the board in SQLite on the Gateway. The Gateway verifies human identities and the board checks permission on each action. The app declares its board data directory private to the Gateway using Crew's data mask. Anyone with direct access to the Gateway files can still read the database.

## Develop from source

```powershell
npm ci
npm test
npm run lint
npm run package
```

`npm run package` builds `ui/dist/index.mjs` and assembles `release/haunted-switchboard-0.1.0/` for installation. The install folder contains the compiled dashboard page and the app's backend code. The original Meera, Ravi, and Tara scenario remains in the regression tests.

`src/domain/` holds the matching and consent rules. `src/server/` applies those rules inside each write transaction. `backend/routes.py` uses the Gateway's authenticated human principal and returns only the current viewer's data. The `.kiro/` directory contains the original spec, steering, and test hook plus the Crew cutover notes.

## How I used Kiro

- **Kiro agent chat and specs.** I used Kiro to turn the idea into requirements, a design, and tasks. The spec defines how skill, availability, and Focus determine who can help. I used those requirements to write Vitest cases for matching and invitation consent. [Kiro spec](.kiro/specs/haunted-switchboard/)
- **Kiro steering and hooks.** Steering gave each short session a routine for reading the spec, running checks, and recording the next action in `HANDOFF.md`. A `PostFileSave` hook is configured to run `npm test` on TypeScript source saves. All 58 tests passed in the release check. [Steering](.kiro/steering/session-protocol.md) · [Test hook](.kiro/hooks/test-on-save.json)
- **Kiro Crew and App Kit.** The app manifest registers a dashboard page and an app-scoped API. Crew supplies each member’s verified identity to the Gateway, where Switchboard checks invitation permissions and filters private asks. I used the Crew CLI to install the package and verified a private handoff in three separate Crew sessions. [App manifest](app.json)

## License

Released under the [MIT License](LICENSE).

