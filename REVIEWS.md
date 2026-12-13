# Credora review analyzer

Open [Review analyzer](http://127.0.0.1:4181/review-analyzer) inside the Credora workspace. The sidebar and top bar stay visible during analysis and in reports and history. The Credora logo returns to the dashboard. Signed-in users can open **Workspace checks** for dataset analysis and case tools. Guests can use the analyzer with device storage. The standalone HTML still works offline.

## Run

Use a single Uvicorn process with Python 3.11. The existing server configuration supplies the Wafer key. To configure a fresh installation, set the environment variables listed in .env.example in the server environment. The application does not read a .env file automatically.

From the project directory in PowerShell, use the existing .venv or create one first with `py -3.11 -m venv .venv`.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m unittest -v test_reviews test_backend
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 4181
```

From Bash on a system with Python 3.11, use the following commands.

```bash
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m unittest -v test_reviews test_backend
.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 4181
```

## Storage and recovery

Startup creates an empty version 1 JSON database at `data/reviews.json` beside the app. Override its location with CREDORA_REVIEWS_JSON before startup. Protect the file like the account database because review text is stored in plain text. Keep it outside the public workspace folder. Use one server process per store. Commits replace the file atomically. A committed report belongs to a signed-in account across its datasets. Uncommitted results expire after ten minutes or when the process exits. Deleted IDs remain reserved without retaining review text.

Signed-in account mode sends only the rating and optional review text to Wafer for analysis of written reviews. Star-only submissions use a deterministic result. Guest mode, the on-device option, and local fallback checks save in this browser. Browser history is visible to people who share that browser profile. Open the HTML file directly for offline checks. The history source buttons separate account reports from device reports. A report URL is private and requires the corresponding account or device. Sharing sends only the edited report text on explicit action.

No SQL migration is needed. Existing users, workspace checks and conversations remain in SQLite. To roll back, stop Uvicorn, keep a backup of the JSON file, restore the original app.py, backend.py, workspace/app.js, workspace/dashboard.js, requirements.txt and .gitignore, then restart. The previous version ignores the new report files. Unit tests use temporary stores and provider fixtures. They require no live key.
