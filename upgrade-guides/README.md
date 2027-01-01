# Upgrade guides

`upgrade-guides.json` says what each VitNode release asks of the projects that upgrade to it. `vitnode upgrade plan` reads the published copy, `upgrade-guides.v1.json` on the `update-manifest` branch.

- A pull request that breaks something, needs a manual step or changes a table adds an entry to `changes`.
- Before a release, someone goes through everything since the last one and adds the span to `reviewed`. A release in no span counts as not reviewed, and every upgrade to it asks a person to read the release notes.

The **Publish upgrade guides** workflow validates the file on every pull request. Entries go out with their release, never before it.

Every field, and an example: https://vitnode.com/docs/dev/updates/upgrade-guides

Only real releases belong here. Examples live in the documentation and the tests.
