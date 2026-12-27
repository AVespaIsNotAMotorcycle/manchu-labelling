# Manchu Labelling

A full-stack MERN app for crowdsourcing labels on images of words from historical scans. The labels
become training data for Manchu OCR models.

**The dataset is the product.** It must be usable by people other than the project owner, so weigh
every design decision by what it means for the published data: provenance, licensing, documentation,
and reproducibility.

**[SPEC.md](SPEC.md) is the source of truth for the design.** Read it before starting work, and keep
it up to date when a decision changes. Items marked **[Proposed]** are not yet approved, so check with
the owner before relying on them.

## Commands

```sh
npm install                  # install all workspaces
npm test                     # run all tests
npm run typecheck            # typecheck packages and server
npm run build -w client      # typecheck and build the client
docker compose up -d mongo   # MongoDB on port 27018
npm run dev -w server        # API on port 3001
npm run dev -w client        # client, proxying /api to the server

python3 -m venv .venv && .venv/bin/pip install -r pipeline/requirements.txt
.venv/bin/python pipeline/fetch_volume.py 10499177    # download a Harvard volume to data/
.venv/bin/python pipeline/segment.py 10499177         # segment it into word crops
.venv/bin/python pipeline/fetch_volume.py PPN3306132969 --source stabi
.venv/bin/python pipeline/segment.py PPN3306132969 --pages 3 4 5 --single-pages --mixed-columns
.venv/bin/python pipeline/align_transcription.py PPN3306132969 --image-offset 1 --reference 10499177
.venv/bin/python pipeline/review_candidates.py PPN3306132969   # yes/no review at http://127.0.0.1:8765
.venv/bin/python pipeline/review_candidates.py PPN3306132969 --export <file>   # confirmed crops
.venv/bin/python pipeline/classify_scripts.py PPN3306132969 --reference 10499177   # before import-segments
npm run import-segments -w server -- 10499177 --production manuscript --script regular
.venv/bin/python pipeline/build_training_bank.py --photos <dir> --lexicon <file> --fonts client/src/fonts --volume 10499177
npm run import-training -w server -- --script regular
npm run import-training -w server -- --script regular --bank data/training/<name>   # a later, smaller bank
npm run import-known-labels -w server -- --volume URN-3:FHCL:10499177 --origin "<who>" <file>   # hidden checks
npm run check-results -w server                                 # each user's hidden check results
npm run hold-back -w server                                     # hold back words imported before the rule
npm run move-checks-to-quiz -w server -- --count 100 [--dry-run]  # manuscript checks become quiz images
npm run copy-data -w server -- export <new folder>               # prepared data only, for a new server
npm run create-user -w server -- person@example.com [--admin | --reviewer]   # prompts for the password
npm run set-role -w server -- person@example.com reviewer        # labeler, reviewer, or admin
npm run create-invite -w server -- [--email person@example.com] [--role reviewer]   # prints a link
npm run set-volume -w server -- URN-3:FHCL:10499177 --split train --license <name> --rights cleared
ANNOTATOR_ID_SECRET=... npm run export-release -w server -- 0.1.0   # writes data/releases/0.1.0
npm run set-release-doi -w server -- 0.1.0 10.5281/zenodo.<id>    # after uploading
```

## Layout

- `packages/script`: conversion between Manchu Unicode, Abkai, and Möllendorff, shared by client and server
- `packages/passwords`: rules for new passwords, shared by client and server
- `server`: Express API, written in TypeScript and run directly by Node
- `client`: React app built with Vite. Optional fonts go in `client/src/fonts/`, which is not in git
- `pipeline`: offline Python jobs for fetching and segmenting scans
- `data`: downloaded scans, generated crops, and local image storage, not in git
- `deploy`: production Docker Compose, Caddy, and backups. See `deploy/README.md`

## Testing against a browser

The owner runs dev servers on ports 3001 and 5173 against the `manchu-labelling` database, and another
project's MongoDB uses port 27017. Run browser tests on other ports with `MONGODB_URI` set to a throwaway
database, and `API_TARGET` pointing the client at that server.

## Working agreements

- **Work in small, frequent commits.** Each commit should be one logical change.
- **Commit directly to `main` for now.** This may change once a production version has users.
- **Check in with the owner often, especially on design changes.** This includes data models, label
  taxonomies, trust and scoring rules, export formats, and anything else that shapes the dataset. Do
  not settle these alone or bundle them into implementation work. Raise them first.
- Prefer stopping at a small reviewable milestone over completing a large stretch of work unreviewed.

## Rules that are easy to break

- **Never send a quiz answer before the user answers.**
- **Never let the API reveal a hidden check image.** Responses, image URLs, and IDs must look the same
  as those for ordinary images, and the client must not receive answers.
- **Never send an image ID or storage key to a labeler.** They are the same for everyone, so labelers
  could share which images are checks. Use the user's assignment or label ID, and `server/src/handles.ts`.
- **Never delete or overwrite labels.** Annotations are append-only, and trust is computed at export.
- **Transcriptions record what is written,** not the intended word.
- **Do not add public registration** until the security checklist in SPEC.md is done.
- **Never commit the fonts in `client/src/fonts/`.** They are all rights reserved and this repo is public.
- **Manchu Unicode is the stored form, without variation selectors.** Abkai is only an input method.
