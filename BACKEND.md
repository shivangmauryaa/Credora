# Credora on localhost

Open [Credora](http://127.0.0.1:4181/) and use the arrow or Launch Studio. The mini landing page and /home are always public. Login opens the dashboard when the session is still valid. Use the same hostname throughout a session.

## Run or restart

From the Credora directory in PowerShell, run the server with the project environment.

```powershell
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 4181
```

The existing `node serve.cjs` command also starts this server. [API documentation](http://127.0.0.1:4181/docs) is available while it runs. To rebuild the environment, use Python 3.11, create a virtual environment and install the requirements.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

The FastAPI server includes the live product checker at `POST /api/analyze`. The original Flask server remains optional for clients configured to use port 5000. A product listing may lack price, review samples or a published grade. The application leaves missing fields unavailable. It sends the submitted product link or product ID to the relevant Amazon and RateBud services. Raw CSV rows and attachment files are processed on this machine. See the Wafer section for chat and summary processing.

## Workspace

Choose **Bulk analysis**, select a UTF-8 CSV, check the column mapping, then choose **Run analysis**. You can pause, resume or cancel while Credora checks the rows. A pause expires after five minutes. Once saving begins, the server commits the dataset and its run summary together.

**Recent runs** shows the original flags at the 50-point threshold. Select a run to inspect its primary signals, open the reviews or export a CSV. Opening a run selects its dataset across the workspace. Later moderation decisions and threshold changes appear on the dashboard. New imports also save the row number, reason, rating and a short review preview for skipped rows. Older datasets have only the skipped count.

- Files can contain up to 60,000 rows and 32 MB. Review text is required and limited to 16,000 characters. Ratings are optional and must be between 1 and 5. Empty texts, invalid ratings and oversized fields are skipped.
- A text column named `text_`, `text`, `review_text`, `review`, `body` or `content` works automatically. Column mapping also supports category, seller, product, reviewer, ISO date, marketplace and verified purchase. Reviewer identifiers are replaced with dataset-specific aliases. Labels are excluded from inference.
- The project CSV has no seller, product ID, reviewer ID or time fields. Those sections need the corresponding fields in an import. No sample entities are generated.
- Browser filters and unsent drafts last for the current tab. The server saves cases, audits, moderation decisions, evidence, entity notes, watchlists, imported reviews, sent chats, recent checks and preferences in SQLite. Reload to see changes made by another team member. The UI loads the latest 250 chat exchanges and 25 checks per person and dataset, and up to 1,000 recent log entries.
- Owners can grant access to an existing registered account by email from Team members. No email is sent. Make sure the address belongs to the intended person. Shared workspaces appear in the profile menu. Owners manage membership, admins manage datasets and thresholds, analysts can import and investigate, auditors can investigate, and viewers have read access plus private checks and chat. Chat history and single review checks are private to each account.
- Removing a dataset removes its stored reviews, associated investigations and personal history for all members. Activity records remain. Original CSV files are untouched.

## Model and interpretation

`review-model.npz` contains TF-IDF vocabulary, weights, evaluation data and scores for known text fingerprints. Training uses English review text only. CG denotes computer-generated text and OR denotes original text. The ML performance screen reports five-fold evaluation grouped by normalized text, including the confusion matrix. The model is fitted on the full corpus for unseen text. Known training examples use held-out scores, so re-importing the supplied CSV does not simply reproduce the labels.

The risk score is the higher of the generated-text estimate and the wording-rule score. The default flag threshold is 50. An analyst decision takes precedence. Trust is the percentage retained. The adjusted rating averages the retained reviews that have a rating. Validation metrics apply to the classifier alone. Text classification cannot verify a purchase, infer intent or prove fraud. The chat assistant uses Wafer for replies and falls back to local templates and calculations when necessary.

Run the following to check the backend or retrain after replacing the labeled training CSV. Retraining replaces the model artifact. Restart the server afterwards. Previously stored review scores and audit snapshots remain unchanged.

```powershell
.\.venv\Scripts\python.exe -m unittest -v test_backend
.\.venv\Scripts\python.exe screening.py
```

## Wafer AI

The local FastAPI process calls the [Wafer Chat Completions API](https://docs.wafer.ai/serverless) using GLM-5.3-Flash. The key stays on the server. Chat streams replies from Wafer using the current question and up to three recent Wafer exchanges from that account, dataset and thread. Choose Dataset to opt into sharing summary totals. On device mode processes messages on the local server. The Credora logo returns to the dashboard. Do not type private or confidential values into free-form chat. Explicit review checks and attachments are scored locally. The summary calls for single checks, audits and executive reports send calculated metrics and signal labels. Bulk screening uses no external model calls.

The classifier, analyst decisions and audit numbers remain authoritative. AI explanations are advisory. When the service is unavailable, Credora still returns the local results. New chat entries show which service answered. No external provider messages are executed as commands.

To replace the key, run the following from the project folder in a Windows terminal under the same user as the server. The prompt hides input. The setup writes an encrypted, user-bound credential under `%LOCALAPPDATA%\Credora\wafer.dpapi`. The service reads it on each generation request.

```powershell
.\.venv\Scripts\python.exe wafer.py setup
.\.venv\Scripts\python.exe wafer.py check
```

An optional server environment variable `WAFER_API_KEY` takes precedence. Set `WAFER_MODEL` to select another supported model, or `WAFER_ENABLED=0` to use only local processing. Restart after editing environment variables. The credential is shared by the local server's signed-in users and requests can use API credits. Keep this instance on loopback. The automated tests disable live calls.

The chat page shows animated waves, an emblem, waiting dots and a live cursor. Chat settings include reduced motion, and the system motion preference takes priority. Only completed replies are saved. Regenerate replaces the latest exchange on success. Drafts, interrupted replies and text attachment files stay out of saved history. Share previews the text before copying or exporting.

## API notes

The authenticated `GET /api/chat/status` checks Wafer model availability. `POST /api/datasets/{id}/chat/stream` returns newline-delimited JSON text chunks and a completion record. The non-streaming `/chat` API for that dataset remains available.

Session authentication uses the existing HTTP-only login cookie. Use `GET /api/workspace` to read available workspaces, active dataset, role, model metrics, saved records and preferences. `X-Workspace` selects a workspace by owner ID. Dataset endpoints independently check membership. The UI also supplies `X-Account` to detect a change of account between tabs.

`POST /api/datasets?name=reviews.csv` accepts the raw UTF-8 CSV body. The optional `mapping` query parameter is a JSON object of column names to zero-based indexes. Fetch rows from `GET /api/datasets/{id}/reviews`. Shared writes to cases, settings, reviews, evidence, entities, audits and dataset deletion require `If-Match` with the dataset version. A successful update returns a new version. On HTTP 409 reload before applying the change again.

This setup is for local use. The browser loads one active dataset at a time. Keep `credora.sqlite3`, any database backups and the project directory private. Only the workspace assets are mounted as static files. Back up SQLite before moving the project. Set `CREDORA_DB` to use a different database path. The automated tests use a temporary database.
