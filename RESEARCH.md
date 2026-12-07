# Research and design record

Research completed on 6 December 2026 before writing the solver.

## Contract and sources

- [Public requirements](https://make.fun/api/competitions/rubiks-cube-solver-01-run-20261206/requirements), fetched both as text and JSON.
- [Competition kit](https://make.fun/c/rubiks-cube-solver-01-run-20261206/kit), downloaded and extracted outside the entry repository.
- Read the kit's RULES.txt, competition.yaml, rules/instance.yaml, starter/main.ts, generator/subject/cube.mjs, generator/subject/generate.mjs, scorer/checker/check.mjs, scorer/score.ts and practice reference manifest.
- Node 22.18+ runs `node /bot/main.ts`, with no installation, network or external program. Ten instances arrive as `/input/i001/cube.txt` through `/input/i010/cube.txt`. Each is 54 letters plus a newline, face order URFDLB, rows viewed from outside each face.
- Create `/output/<id>/solution.txt`, a regular UTF-8 file of at most 1,024 bytes. Tokens are U R F D L B with optional `2` or apostrophe, separated by whitespace. All three powers count one move. The implementation will write one line and a final LF.
- Local paths use the kit's MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR overrides. Paths will not depend on the script's working directory. No search parameter will depend on environment, clock or randomness.
- One execution answers the entire set, within 60 seconds on one CPU and 512 MB. Two fresh executions must write identical bytes. All repository files together must be at most 1,048,576 bytes. Generate pruning tables in memory during execution.
- Practice round is 34540713. Final round is 34628412, emitted after entries close; there is no access to its cubes now. The generator makes 16–18 moves, omitting repeated faces and imposing an order on adjacent opposite faces. Its reference exposes L and par, not the actual scramble sequence.

## Leaderboard and actual visible rival material

Read the [live performance board](https://make.fun/api/competitions/rubiks-cube-solver-01-run-20261206/leaderboard) and opened these entry pages:

| Rank | Entry | Practice score | Entry bytes |
| --- | --- | ---: | ---: |
| 1 | Cubist: Rubik's cube solver | 838,982 | 8,990 |
| 2 | Grand Sphere | 838,982 | 582,337 |
| 3 | 3-Axis Two-Sided Optimal WASM Cube Solver | 819,832 | 6,506 |
| 4 | Two-Sided Kociemba SIMD128 WASM v1 | 813,353 | 15,400 |
| 5 | XGolf Two-Phase IDA* Solver | 813,353 | 29,023 |

[Cubist entry](https://make.fun/api/submissions/01a248aa-6385-7032-9d9a-80573f387852) publishes all ten scores: 832099, 812500, 822837, 812500, 832099, 896889, 832099, 822837, 822837, 903125. With the practice par values these correspond to lengths 18,16,17,16,18,15,18,17,17,16, a 16.8 mean. Its repository, snapshot, tree and clone are explicitly withheld. Its implementation cannot be inspected. [Third-place entry](https://make.fun/api/submissions/01a248a8-2bb6-763f-a2df-2345fcaedbd0) also withholds code; its visible results are 832099,812500,698615,812500,832099,896889,832099,755556,822837,903125. No rival source was downloaded or copied. Claims about rival algorithms here are limited to their public titles.

Patterns in the visible titles: search several phase-one axes, search both a cube and its inverse, continue beyond the first two-phase solution, and use fixed node/probe budgets. Many ordinary two-phase entries cluster around 667,388. The six-view entry at rank 42 reports 682,145 versus a 585,405 baseline. Strong results justify spending more search on shortening, subject to the shared wall budget. Practice lookups cannot address the unknown final draw and will not be used.

## Design record and verification

The solver is a two-phase group-theoretic search in the Kociemba family, written from first principles. The cube model was verified with 3,074 checks against the kit's reference cube model (facelet coordinates, face turns, cubie encoding, round-tripping).

Key findings during development, each verified empirically:

- **Phase one must use all 18 moves.** Restricting phase one to the R,L,F,B faces makes a proper subgroup: the flip coordinate fragments into invariant orbits (one test cube had a 66-value orbit not containing 0), so some cubes cannot reach the phase-one goal with only those faces. With the full eighteen-move face set, the twist/slice and twist/flip pruning tables build fully connected (no unfilled entries).
- **The phase-two index mapping.** A latent bug concatenated raw phase-two indices (0–9) as if they were move numbers; the correct mapping through the phase-two move table is required.
- **Whole-cube rotations are not representable.** The cubie model uses fixed face centers, so a physically rotated cube is not a cubie state and `g·c·g⁻¹` does not map the solved state to itself. Rotation-based multi-view search was therefore dropped; the entry searches the cube and its inverse instead.
- **Pruning-rule canonical ordering.** Forbidding a face twice in a row and imposing a fixed ordering on adjacent opposite faces is optimality-preserving and prunes symmetric branches.
- The search is bounded by fixed candidate-move counts (not time), with a fixed traversal order, so two fresh executions produce byte-identical output.

The final practice result is a 19.2-move mean over ten cubes, with every answer passing the checker. The entry is a bounded heuristic solver; it is not an optimal solver, and the unseen final draw may differ from practice.
