# Synthetic Backup Fixtures

The input files here are generated from the bundled sample scripts. They contain no personal browser data. Use them to test a new implementation or to populate a disposable local preview.

| File | Expected result |
| --- | --- |
| [legacy-domain-v1.json](legacy-domain-v1.json) | Bare single graph, 42 subject entries, 99 relationships and five collections. No workspace hint. |
| [personal-only-v1.json](personal-only-v1.json) | Scoped single graph with `workspace = personal`, 37 fictional entries, 83 relationships and six collections. |
| [all-workspaces-v2.json](all-workspaces-v2.json) | Both graphs, five cross-links, all five subjects included. The initial view is Personal. |
| [math-only-view-v2.json](math-only-view-v2.json) | The same full data, with only Mathematics included in Connected. The projected graph contains 45 entries and 97 links. |

The math fixture intentionally includes the excluded subjects in storage. It tests whether the query layer hides them while keeping them recoverable. The reference's full file restore opens Personal. Select Connected to see the saved subject selection.

Run `npm run fixtures:check` to compare all four files against a clean synthetic initialization. To regenerate intentionally after a reviewed reference change, use `node tools/fixtures.mjs --write`. Do not substitute an actual backup here.
