# Kiroween submission

Haunted Switchboard v0.1.0 is a Kiro Crew App. The installable release is `release/haunted-switchboard-0.1.0.zip`. Extract the archive and install the folder containing `app.json` in Kiro Crew.

## Elevator pitch

A haunted Kiro Crew board that shows what’s blocked and who has 15 minutes to help.

## Project thumbnail

[Haunted Switchboard thumbnail](release/haunted-switchboard-thumbnail.png) is a 1536 × 1024 PNG (3:2, 2.5 MB).

<details>
<summary>Built-in image generation prompt</summary>

```text
Use case: ads-marketing. Create an opaque 3:2 landscape Devpost gallery thumbnail. A mischievous lavender sheet ghost on the right plugs a glowing amber patch cable into a compact antique brass telephone switchboard. Give its round eyes and the bright loop of cable strong silhouettes. Use a plum backdrop, warm brass, lavender and subtle teal accents, with sculpted storybook illustration and theatrical lighting. On the left, set the exact title “THE HAUNTED SWITCHBOARD” in large, cream, condensed slab-serif letters on three lines. Keep the text and ghost within generous crop-safe margins, with clear contrast at small card size. Playful Halloween mood. Show only the title, with no logo, watermark, or badge.
```

</details>

## About the project

### Inspiration

A task can stall over a question that takes five minutes to answer. In a coworking space, finding someone with the right skill who’s free can take longer than the help itself. I wanted teammates to be able to say when they had time and ask for help on a specific task. An old telephone switchboard gave me a visual way to show when two people connect.

### What it does

The Haunted Switchboard is an installable app for Kiro Crew. One board shows what’s due, who needs a hand, and who’s available. Teammates choose the skills they can offer and open a 15-minute availability window or turn on Focus.

In the demo, Meera needs a pitch review for her client deck. Her blocker appears as a ghost. She invites Ravi, who has offered pitch review, and the cable lights up when he accepts. Meera saves **Open with the customer quote** as the next step on the task.

### How I built it

I used Kiro to turn the idea into requirements, a design, and tasks with checks for each part. Steering and a running `HANDOFF.md` carried the latest test results and next action across short sessions. I built the first board with React, TypeScript, and Vite, then used Codex to help package it for Crew’s sidebar. The Crew Gateway verifies each member’s identity and stores the shared board in SQLite.

### Challenges I faced

The prototype used a role picker and saved its state in one browser. The shared Crew app needed to know who was acting and send each member only what they were allowed to see. A private ask can sit on a task the whole room can see, so the Gateway filters both the ask and its saved next step. I verified this with three separate Crew sessions. Tara could see the deck while Meera and Ravi could see the private handoff.

### What I learned

Availability can change between an invitation and an answer. Rechecking it when the helper accepts made the workflow behave correctly when someone went into Focus or their window expired. Keeping those rules in TypeScript outside the UI let me reuse them on the Gateway and test simultaneous responses. I also learned to give each spooky cue a job so the board stays understandable at a glance.

## Built with

Kiro, Kiro Crew, TypeScript, React, Vite, Node.js, Python, SQLite, CSS, Vitest, OpenAI Codex

## Try it out links

- **Install Haunted Switchboard**. Once the GitHub release is public, use `https://github.com/tu-tu-op/SpookySwitchboard/releases/tag/v0.1.0`. Attach the built [Crew install ZIP](release/haunted-switchboard-0.1.0.zip) to that release.
- **Source code**. After pushing the source, use `https://github.com/tu-tu-op/SpookySwitchboard`. Include the root `.kiro/` folder and an open-source `LICENSE`.

For the release description, tell judges to extract the ZIP, select the folder containing `app.json` in **Apps → Install from local path** in Kiro Crew, and enable Haunted Switchboard. The Gateway needs Node.js 22.18 or newer. Kiroween accepts a working test build for judging. [Official rules](https://kiroween.devpost.com/rules)

## Release checklist

- Install on Crew 0.14.1 or later with Node.js 22.18 or later on the Gateway host. For the shared workflow, open the app as two members of the same Crew.
- The Windows install and browser checks passed in three independently authenticated Crew invite sessions. Meera sent the invite with Space, Ravi accepted and lit the cable, and Meera saved the next step and reloaded. Tara saw the shared task. Crew kept the direct ask and next step private.
- Publish the source, including the root `.kiro/` directory and an open-source license selected by the owner. Upload the install archive as the test build and include the install instructions from the README.
- Record the working Crew app in a public YouTube video under three minutes. Add the test build, repository, video, and Kiro write-up to Devpost. The proposed category is Costume Contest. The Crew App bonus also calls for a separate public GitHub repo link under the same account and a description of the Crew app. [Kiroween official rules](https://kiroween.devpost.com/rules)

## Walkthrough

1. Open Haunted Switchboard from Crew's sidebar. As Meera, add **Client demo deck** and post a **pitch-review** ask visible only to Ravi.
2. On Ravi's Crew session, offer **pitch-review** and choose **Available for 15 minutes**.
3. As Meera, invite Ravi. Show **Request: pending**. On Ravi's session, accept and show the lit cable.
4. As Meera, record **Open with the customer quote**. Reload and show the saved next step on the task.
5. On Tara's session, show the task and the absence of Meera's private ask and next step. Use the remaining time to show the Kiro spec and focused matching tests.

## Kiro write-up

Kiro's spec, steering and test hook live under `.kiro/`. The matcher and consent rules were built as pure TypeScript and exercised by the Meera–Ravi fixture. The Crew cutover reuses those rules on the Gateway, binds actions to Crew's verified human identity, and stores the shared board in SQLite. The packaged page opens from Crew's Apps sidebar. The final Windows checks covered installation, three Crew-issued invite sessions, a private handoff, and simultaneous acceptance attempts.

