# Knowledge OS

A personal knowledge graph for remembering people and experiences, understanding preferences and following ideas into new subjects. Connect a memory to a person and find it again from their note or the year it happened.

## Run Locally

Use Node.js 22 or later with npm. The current browser prototype and tests need no package installation.

```sh
npm run verify
npm run demo
```

Open [Knowledge OS](http://127.0.0.1:4173/). Stop the server with Ctrl+C. For another port use `npm run demo -- 4183`. Each origin has its own browser storage.

## Try It

1. In **Personal**, choose **Reflect → Memory**. Set the date to April 12, 2018 and write “I went to the museum with [[Mira]].” Save it and try **Timeline → 2018**.
2. Switch to **Domain Knowledge** to explore a subject on its own. Open Machine Learning and switch the graph to Local.
3. In **Connected**, choose Mathematics only. Open Sound Map, follow its link to Graph Theory and then remove Mathematics from the view. Including it again restores the connection.

The sample graph contains fictional personal stories and educational notes. Turn off **Personal examples** to hide sample notes without clearing your own. Text to Graph suggests links locally and waits for your review.

## Project Status

This is a working frontend prototype. It uses HTML, CSS, JavaScript, Canvas and localStorage. The next web milestone is an empty Personal workspace with optional examples, a durable person-to-memory link and retrieval after reload using IndexedDB. See [the fixture guide](fixtures/README.md) for the versioned data samples.

| Directory | Contents |
| --- | --- |
| `apps/demo` | Browser app, fonts, icons and sample graphs |
| `tools` | Loopback preview server and fixture checks |
| `tests` | Workspace, import and portability regression tests |
| `fixtures` | Four synthetic backup formats and views |

## Data and Privacy

This prototype stores unencrypted data in this browser profile. Clearing site data can erase your changes. Workspace filters control visibility within the app. A full JSON backup includes hidden entries and links. Use the example data while evaluating the prototype, keep any exports outside Git and review the replacement scope before restoring a file.

The bundled font and icons include their [Inter](apps/demo/Inter-LICENSE.txt) and [Lucide](apps/demo/Lucide-LICENSE.txt) notices.
