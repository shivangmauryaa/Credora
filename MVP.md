# Credora investigation tools

Open [Credora](http://127.0.0.1:4181/) and sign in. If the server is stopped, use **Start-Credora.cmd** in this folder. The launcher uses the existing Python virtual environment. The optional adapters and the screening playground also use Node.js 22 or later. They run under FastAPI without a second web server.

## Investigate a batch

1. In [Bulk analysis](http://127.0.0.1:4181/bulk-analysis), download the template or import a UTF-8 CSV with a header and a text column. Check column mapping and skipped rows. Existing uploads keep their original results. Import a fresh snapshot to include new fields.
2. Use [Data quality](http://127.0.0.1:4181/data-quality) to see which checks the file supports. Include product, seller, reviewer_id and timestamp for overlap and timing. Use ISO timestamps with time zones when available. Days are grouped in UTC. Reviewer aliases apply within one upload.
3. Open [Campaigns](http://127.0.0.1:4181/campaigns) to investigate wording, shared reviewers and surges. Use Monitoring and Timeline replay for changes over time. Inspect source reviews before making decisions. A screening flag alone cannot establish fraud.
4. Use [Customer insights](http://127.0.0.1:4181/customer-insights) to inspect complaints and strengths, Product integrity to check model, variant and launch_date, and the Rating simulator to test exclusions without editing the dataset.
5. Open a case from a selected group. In [Evidence reports](http://127.0.0.1:4181/investigations), save your notes to the case, export a CSV of all selected rows, or produce an HTML or printed PDF report with up to 30 examples. Screenshot attachments appear in the current HTML or PDF only. Masking applies to text in these reports. Review images, links and CSV data separately before sharing. Share summary includes aggregate counts and the mean rating.
6. [Compare runs](http://127.0.0.1:4181/bulk-analysis/compare) after a second upload. Stable review_id values make matching more reliable. Otherwise the tool compares wording, date, product and rating.

## Questions and evaluation

[Ask Credora](http://127.0.0.1:4181/assistant) uses local rules and links answers to rows in the current dataset. [Chat](http://127.0.0.1:4181/chat) keeps the existing conversation experience. [Review analyzer](http://127.0.0.1:4181/review-analyzer) keeps single-review history. [Image tools](http://127.0.0.1:4181/image-tools) reads screenshots locally and compares photo fingerprints. Verify the wording or visual match before using it as evidence.

[Evaluation](http://127.0.0.1:4181/evaluation) uses independent labels in the label column. Suspicious values include 1, true, fake and suspicious. Genuine values include 0, false, real and genuine. Labels stay out of scoring. CG and OR refer to generated and original text. See [Model performance](http://127.0.0.1:4181/ml-performance) for that classifier. Bulk scoring uses the higher of the local rule score and the generated-text score when available. Initial evaluation uses 50 points. Analyst decisions and workspace thresholds affect later investigations.

## Listings and the browser extension

[Product analyzer](http://127.0.0.1:4181/product-analyzer) looks up a full Amazon or Flipkart listing in the active upload by product_url or ID. Paste reviews one per line, optionally starting each with a rating and a vertical bar. The [Amazon link page](http://127.0.0.1:4181/link) remains available separately.

To use the optional capture extension, open Manage extensions in Chrome or Edge, enable Developer mode, choose Load unpacked and select the **extension** folder alongside this guide. On a product page with visible reviews, click the extension, check its preview, download the CSV and import it into Bulk analysis. It can only capture what the current page exposes.

## Optional connections

Check [Integrations](http://127.0.0.1:4181/integrations) for configuration status. Configure required variables in the server environment before startup. Keep credentials outside the workspace assets.

- The review provider uses `CREDORA_FEED_URL` and an optional `CREDORA_FEED_TOKEN` bearer token. The HTTPS endpoint accepts a JSON POST containing `site`, `id` and `url`. Return a JSON object with a `reviews` array of 1 to 10,000 objects with text and optional CSV fields. Other optional fields include title, price, image, model and seller. Timed feed checks run only while Monitoring is open.
- Webhook delivery uses `CREDORA_WEBHOOK_URL`. Telegram uses `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. Email uses `RESEND_API_KEY`, `CREDORA_EMAIL_FROM` and `CREDORA_EMAIL_TO`. Sending an alert requires an explicit user action. Check the summary first.
- English translation uses the existing Wafer configuration and sends the selected review after confirmation. Screenshot recognition uses Tesseract if available or the built-in Windows OCR engine. Optional Tesseract settings are `TESSERACT_PATH` and `CREDORA_OCR_LANG`.
- The signed-in [API playground](http://127.0.0.1:4181/api-playground) runs local rule checks on 1 to 1,000 reviews without saving a dataset. Its POST requests use the signed-in session, JSON content type and `X-Credora-Chat` set to `1`.

Run `.venv\Scripts\python.exe -m unittest test_reviews test_backend` to check the backend with temporary test data.
