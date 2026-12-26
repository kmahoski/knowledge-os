# Knowledge OS

Keep a local graph of people, memories, preferences and the subjects you study. A new library opens in Personal with six empty collections. You can try the fictional graph without filling in a profile or creating an account.

## Run the web app

Use Node.js 22.14 or 24+ and npm. Run these commands from the repository root.

```sh
npm ci
npm run web
```

Open [the development app](http://127.0.0.1:3010/). For an optimized build with offline support, run `npm run build` and `npm run start`, then open [the built app](http://127.0.0.1:3110/). Both servers bind to loopback. Stop them with Ctrl+C. Each port has its own browser storage. To move data between ports or profiles, use a full JSON backup and review the replacement before confirming.

## Try the first memory

1. Choose **Reflect → Person**. Name the entry **Mira** and save.
2. Choose **Reflect → Memory** and enter **Museum Visit**. Set **Event date** to April 12, 2018. Write a few words and choose **Link notes → Mira**, or mention `[[Mira]]` in the body. Save and reload.
3. Try **Timeline → 2018 → Memories**, search for **Museum** with ⌘ K or Ctrl K, open the graph node, or choose **Mira → Backlinks**. Each route brings you to the same note.

## Explore the app

| Workflow | What to try |
| --- | --- |
| Personal first | Start a blank About Me entry from Reflect or choose Load fictional examples. Hide the Personal examples from the workspace switcher. Editing an example makes it your own. |
| Interactive graph | Choose Global or Local, pan, pinch, zoom and fit. Drag on an unfiltered single workspace to save positions. With a graph node focused, use arrow keys to explore and Shift with arrows to move. All Notes offers a list alternative. |
| Three views | Create a subject in Domain Knowledge. Open Connected and choose domains to view alongside Personal. Edit a note to link across workspaces. Dashed edges mark those connections. |
| Markdown and backlinks | Preview Markdown and resolve duplicate wiki titles explicitly. Links use IDs. After a rename the original wording can remain literal while the connection stays in the inspector. |
| Timeline | Filter dated notes by year, collection and tag. Editing an entry preserves its event date. |
| Reflection | Try any of the six prompts, or write a dated journal entry. Prompts stay separate from authored text. |
| Text to Graph | Paste English text, generate a preview, and review concepts and their supporting sentences. Reject suggestions before adding anything. |
| Discovery | Compare suggested connections based on shared tags and common neighbors. Connect or dismiss them individually. |
| Local and offline | Load the built app online first. The service worker caches the application shell. Notes remain in IndexedDB and can be edited offline. Browser installation depends on the device. |
| Portability | Export the visible workspace as Markdown or partial JSON. Save a full v3 JSON backup for restoration. Import Markdown as a draft or review a v1, v2 or v3 JSON replacement. |

## Storage and recovery

The library is unencrypted and local to this profile. Clearing site data, losing a device or running out of space can affect access. Keep backups in a safe location outside this repository. A full backup includes hidden examples, excluded subjects, Trash, relationships, positions and preferences. A visible export omits excluded records. Words already written in your own notes remain intact.

Trash preserves connections. Use Undo or restore the entry from Trash. A confirmed import keeps one local pre-import checkpoint. **Import & Export → Undo last import** offers to restore that copy and replace subsequent edits. Older same-origin browser keys stay untouched. A valid v2 is preferred over v1. Read failures surface a recovery option. A concurrent edit blocks an outdated save and leaves a downloadable draft.

Before confirming an import or undo, check the destination and **Effect on current library**. The table compares notes, connections and collections by ID after the selected scope is merged. Totals include hidden records without displaying their names. Read the summary beneath the table even when every count is zero. It identifies changes to the active workspace, included subjects, example visibility, display preferences, recent notes, dismissed suggestions and collection order.

For large JSON files or a library with at least 2,000 stored notes, a local web worker checks the file and prepares the totals. This also works offline after the built app has cached its files. In browsers without workers, the page checks the file directly. Press Escape or choose **Cancel review** while the file is being checked to discard the pending import. A replacement starts only when you confirm it.

If the review stops or the file cannot be transferred, choose the file again and check its totals. The current library and the previous undo copy stay intact. If the review remains open after a storage error, free space without clearing this site’s data. Choose **Confirm replacement** again to retry the same reviewed file.

Cancel keeps the current library intact. Undo restores the previous library, including saved edits and recent visits. It replaces changes made after the import. If another tab saves a newer version while you are reviewing a replacement, reload and review the current copy before trying again.

The editor copies the draft, its selected links and recent navigation before saving. One IndexedDB transaction checks the stored library and its generation, validates the edit and preserves connections to excluded subjects. At 128 or more notes, edits to existing notes can reuse a baseline. The first such edit writes independent copies for live use and recovery. Further edits replace only the changed notes and navigation data until the next full write. Editing a 65th distinct note, changing links or settings, and importing data each start a new full snapshot. These thresholds affect storage only. There is no limit on the number of notes you can add.

Earlier builds cannot read the new local edit records. Save a full v3 JSON backup before changing builds. Chrome tests interrupt a schema upgrade and verify that the previous library and import checkpoint still open. Broader browser coverage, formal accessibility testing and permanent deletion controls remain planned work.

## Measuring larger libraries

Search and note lists show 50 matches per page. Use the arrow keys to move between results across pages. On graphs with more than 256 notes, the canvas draws all visible markers and fits labels into the available space. Focus a note and use Home or End to jump to the first or last note. All Notes offers the same entries in list form.

Discover presents 20 suggestions at a time. Use Previous and Next to review more. Connecting or dismissing a suggestion recalculates the ranking and returns to the first page.

- `npm run bench:web` measures validation, copying, the first edit, repeated edits, a whole-library save and adding a connection at 100, 1,000 and 5,000 visible notes. It also tests scoped search, layout, reload and preservation of an excluded link. The benchmark runs in Node with simulated IndexedDB.
- `npm run bench:review` measures JSON parsing, validation and comparison separately in Node. The largest file adds 2,048 bytes to each of 5,001 synthetic notes. It includes an excluded subject and a hidden connection.
- `npm run bench:discover` measures forward and backward paging across overlapping tags and common neighbors. The ranking tests compare every result and explanation with exhaustive enumeration on smaller graphs.
- After `npm run build`, run `npm run bench:browser` with local Chrome. It measures search, selection, edits and zoom on 5,000 visible notes. Run it separately from `test:e2e` since both use port 3190.
  - Preview timing starts at file selection and ends after two frames with a focused heading, correct totals and enabled buttons. The test alternates between a web worker and the fallback, with three disposable profiles per path. It cancels by keyboard and verifies the original backup after reload.
  - Three more profiles measure worker construction, sending the existing library, receiving the summary and retrieving the approved replacement. The initial import warms the worker resources. The test verifies a single transfer after confirmation and exact backup contents after reload.
  - Separate tests time confirmation through the updated graph’s first frame for a fresh import, a replacement after three edits and a visit, and undo. Each scenario uses three disposable profiles. The tests compare full backups after reload, including hidden subjects and links.

## Checks and reference

```sh
npm run typecheck
npm run lint
npm run test:web
npm run build
npm run test:e2e
```

The browser tests use disposable Chrome profiles on port 3190. They need Chrome installed locally. The offline suite closes the browser and reopens the same synthetic profile without a network connection.

The original [v2 browser reference](apps/demo/index.html) uses localStorage and starts populated. Run `npm run verify` for its tests and four [synthetic fixtures](fixtures/README.md). Run `npm run demo` and open [the reference](http://127.0.0.1:4173/). Use `npm run demo -- 4183` if that port is occupied. The reference and its checks need no package installation.

The web app lives in [apps/web](apps/web). Its domain, storage, layout and interchange modules are in [lib](apps/web/lib). Bundled assets retain their [Inter](apps/demo/Inter-LICENSE.txt) and [Lucide](apps/demo/Lucide-LICENSE.txt) notices.
