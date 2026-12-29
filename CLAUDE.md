# Phone deck

- Commit each finished piece locally, by path. There is no GitHub repository yet: don't create one and don't push unless asked.
- Plain words, the point first. The user decides, Claude does the technical work.
- The phone may only trigger actions from a fixed list, only from the home network, and only after pairing. Never let it run free commands on the PC.
- Never put passwords, pairing codes, network names or device ids in the repository.
- After a finished and committed change, run `node tools/release.js`, so the deck that starts with Windows gets it. Work with `--preview`, not on the running deck.
- `docs/setup.md` is for complete beginners, `docs/architecture.md` for maintenance. When a step, part, port or file changes, change them (and the diagrams) in the same commit.
- It has to work on anyone's PC: no fixed drive letters or folders in the code. Places of this PC go in `settings.local.json`.
