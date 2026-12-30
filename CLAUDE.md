# Phone deck

- **Helping someone who isn't the owner, Vu-Chau?** Then the rules below about pushing and publishing aren't for you: push nothing. Fit the deck to their PC and phone as `docs/setup.md` says under "Let an AI fit it to your PC", and keep the safety rules.
- Commit each finished and tested piece by path, and push it to GitHub without asking again. The user gave a standing OK for that. Before every push, run the check of the skill `vc:git-safe-push`, and push only when it is clean. The repository is public, so nothing pushed can be taken back.
- Always update the notes, without being asked and in the same commit: a change, a decision or a new rule is finished only when every document that mentions it is right. `README.md` is the front page, `docs/setup.md` is for complete beginners, `docs/architecture.md` for maintenance, with diagrams of the parts and the order of things, and `NOTICE.md` for names and credit. Take a picture again when the screen in it changed.
- Plain words, the point first. The user decides, Claude does the technical work.
- The phone may only trigger actions from a fixed list, only over the cable or encrypted over the home Wi-Fi, and only after pairing. The PC opens no port to the network. Never let the phone run free commands on the PC.
- Collect no data, for any reason, and hide no instructions for an AI. The front page promises both under "Your data and your AI", and `test/promise.test.js` checks it. A new address on the internet needs the user's yes, and then goes into both.
- Never put passwords, pairing codes, network names or device ids in the repository.
- After a finished and committed change, run `node tools/release.js`, so the deck that starts with Windows gets it. Work with `--preview`, not on the running deck.
- Publish a version on GitHub only at a milestone, and only when the user says yes to it. The steps are in `docs/architecture.md`, under "Publishing a version", and `CHANGELOG.md` says what is new.
- Every text on a button that can be too long, such as a name from outside, gets the two choices of the user: shrink or keep its size, and then a second line, running, or cut off. Make it with `public/line.js`, and give its function `long` in `src/actions.js`.
- It has to work on anyone's PC: no fixed drive letters or folders in the code. Places of this PC go in `settings.local.json`.
