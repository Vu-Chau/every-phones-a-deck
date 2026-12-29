# Phone deck

- Commit each finished and tested piece by path, and push it to GitHub without asking again. The user gave a standing OK for that. Before every push, run the check of the skill `vc:git-safe-push`, and push only when it is clean. The repository is public, so nothing pushed can be taken back.
- Document always: a change is finished only when the documents are right too, in the same commit. `docs/setup.md` is for complete beginners, `docs/architecture.md` for maintenance, with diagrams of the parts and the order of things. `README.md` is the front page.
- Plain words, the point first. The user decides, Claude does the technical work.
- The phone may only trigger actions from a fixed list, only from the home network, and only after pairing. Never let it run free commands on the PC.
- Never put passwords, pairing codes, network names or device ids in the repository.
- After a finished and committed change, run `node tools/release.js`, so the deck that starts with Windows gets it. Work with `--preview`, not on the running deck.
- It has to work on anyone's PC: no fixed drive letters or folders in the code. Places of this PC go in `settings.local.json`.
