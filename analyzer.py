"""Run with python analyzer.py alongside the Credora FastAPI server."""

import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from functools import lru_cache
from time import time
from urllib.parse import urljoin, urlsplit

import requests
from bs4 import BeautifulSoup
from flask import Flask, abort, jsonify, request
from flask_cors import CORS

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 8192
LOCAL_ORIGINS = {"http://localhost:4181", "http://127.0.0.1:4181"}
CORS(app, resources={r"/api/analyze": {"origins": list(LOCAL_ORIGINS)}})
MARKETS = {"amazon." + suffix for suffix in
           "com in ca com.mx com.br co.uk de fr it es nl se pl com.be ie co.za com.tr "
           "ae sa eg co.jp sg com.au cn".split()}
SHORT = {"amzn.to", "amzn.in", "amzn.eu", "amzn.asia", "a.co"}
ASIN_PATH = re.compile(r"/(?:dp|gp/product|gp/aw/d|aw/d|product)/([a-z0-9]{10})(?:/|$)", re.I)
HEADERS = {
    "User-Agent": ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                   "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}


def product_id(url):
    for _ in range(4):
        parsed = urlsplit(url)
        host = (parsed.hostname or "").lower().removeprefix("www.")
        if (parsed.scheme not in {"http", "https"} or parsed.username is not None
                or parsed.password is not None or parsed.port not in (None, 80, 443)
                or host not in MARKETS | SHORT):
            raise ValueError("Unsupported Amazon link")
        match = ASIN_PATH.search(parsed.path)
        if host in MARKETS and match:
            return match[1].upper(), host
        if host not in SHORT or not re.fullmatch(r"/[a-zA-Z0-9/_-]{1,150}", parsed.path):
            break
        # Follow short links one hop at a time. Each destination is checked above.
        with requests.get("https://" + host + parsed.path, allow_redirects=False,
                          stream=True, timeout=2, headers=HEADERS) as response:
            if not response.is_redirect:
                break
            url = urljoin(url, response.headers["Location"])
    raise ValueError("Product ASIN could not be resolved")


def parse_report(html, asin):
    soup = BeautifulSoup(html, "html.parser")
    metas = {m.get("name"): (m.get("content") or "") for m in soup.find_all("meta") if m.get("name")}
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            article = json.loads(script.get_text())
        except ValueError:
            continue
        if not isinstance(article, dict) or article.get("@type") != "Article":
            continue
        product = article.get("about") or {}
        if product.get("sku") != asin:
            continue
        props = {p["name"]: str(p.get("value", "")) for p in article.get("additionalProperty", []) if "name" in p}
        try:
            score = int(str(props.get("Trust Score") or metas.get("ai:trust_score", "")).rstrip("%"))
        except ValueError:
            break
        grade = props.get("Trust Grade") or metas.get("ai:grade", "")
        if not 0 <= score <= 100 or grade not in {"A", "B", "C", "D", "F"}:
            break

        flat = " ".join((soup.main or soup).stripped_strings)
        page = (soup.main or soup).get_text("\n")

        ratings = re.search(r"([0-5](?:\.\d+)?)\s*\(\s*([\d,]+)\s*Amazon ratings", flat)
        sample = re.search(r"Based on\s+([\d,]+)\s+sampled reviews", flat, re.I) or \
            re.search(r"Checked\s+([\d,]+)\s+sampled reviews", flat, re.I)
        price = re.search(r"Buy on Amazon\s+([^\s\d(]{1,4}\s?[\d.,]+)", flat)
        total = int(ratings[2].replace(",", "")) if ratings else (
            int(metas["ai:review_count"]) if metas.get("ai:review_count", "").isdigit() else None)
        sampled = int(sample[1].replace(",", "")) if sample else None

        def lines_between(heading, following):
            match = re.search(re.escape(heading) + r"\s*(.*?)\s*" + following, page, re.S)
            if not match:
                return []
            out = [re.sub(r"\s+", " ", line).strip() for line in match[1].split("\n")]
            return [line for line in out if 1 < len(line) <= 120][:6]

        pros = lines_between("Commonly Praised",
                             r"(?:Common Concerns|Frequently Asked Questions|Our Recommendation|"
                             r"How This Compares|The\s+[^\n]{0,80}?achieves)")
        cons = lines_between("Common Concerns",
                             r"(?:Frequently Asked Questions|Our Recommendation|How This Compares|"
                             r"The\s+[^\n]{0,80}?achieves)")

        segment = re.search(r"Sample Review Excerpts\s*(.*?)(?:These are direct excerpts|How This Compares)", page, re.S)
        samples, seen = [], set()
        if segment:
            for quote in re.findall(r"“\s*(.*?)\s*”", segment[1], re.S):
                quote = re.sub(r"\s+", " ", quote).strip()
                if len(quote) < 8 or quote in seen:
                    continue
                seen.add(quote)
                samples.append(dict(author="Amazon reviewer", text=quote, tag="Excerpt",
                                    tagClass="status-info",
                                    reason="Direct excerpt from a sampled Amazon review."))

        signals = []
        for label in ["Review Content Quality", "Reviewer Credibility", "Review Velocity",
                      "Review Distribution", "Seller Reputation", "Product Consistency", "Brand Trust"]:
            metric = re.search(re.escape(label) + r"\s+(\d+)\s*%\s*weight\s+(\d+)\s*/\s*100", flat)
            if metric:
                weight, value = int(metric[1]), int(metric[2])
                status = "pass" if value >= 80 else "warn" if value >= 65 else "flag"
                signals.append(dict(name=label, status=status,
                                    detail=f"{value}/100 · {weight}% weight in the published score."))

        verdict_label = None
        vm = re.search(r"Grade\s+[A-F]\s*:\s*([A-Za-z][A-Za-z ]{2,40})", page)
        if vm:
            verdict_label = vm[1].strip()
            verdict_label = verdict_label[:1].upper() + verdict_label[1:]
        if not verdict_label:
            verdict_label = {"A": "Highly trustworthy reviews", "B": "Generally trustworthy reviews",
                             "C": "Mixed review authenticity", "D": "Likely suspicious reviews",
                             "F": "High fake-review risk"}.get(grade, "Credora review grade")
        om = re.search(r"Our Verdict:\s*(.+?)(?:Based on\s+\d+|$)", page, re.S)
        verdict_desc = re.sub(r"\s+", " ", om[1]).strip() if om else (article.get("description") or "")
        if len(verdict_desc) > 600:
            verdict_desc = verdict_desc[:600].rsplit(" ", 1)[0] + "…"

        suspicious = int(metas["ai:suspicious_percent"]) if metas.get("ai:suspicious_percent", "").isdigit() else None
        breakdown = dict(authentic=max(0, 100 - suspicious), suspicious=suspicious, ai=None) if suspicious is not None else None

        def grab(start, stops):
            match = re.search(start + r"\s*(.*?)(?=\s*(?:" + "|".join(stops) + r"))", page, re.S)
            if not match:
                return []
            return [re.sub(r"[ \t]+", " ", line).strip() for line in match[1].split("\n") if line.strip()]

        insights = []
        for title, start, stops in [
            ("What We Saw in the Reviews", r"What we saw in the reviews", [r"Score Breakdown by Signal"]),
            ("Key Signals Detected", r"Key Signals Detected", [r"Sample Review Excerpts", r"These are direct excerpts"]),
            ("Review Timeline & Velocity", r"Review Timeline & Velocity", [r"What Our Analysis Found", r"What Reviewers Are Saying"]),
            ("How This Compares", r"How This Compares", [r"What We Couldn.t Verify", r"Our Recommendation", r"Frequently Asked Questions"]),
            ("What We Couldn't Verify", r"What We Couldn.t Verify", [r"Our Recommendation", r"Frequently Asked Questions"]),
            ("Quick Buyer Checklist", r"Quick Buyer Checklist", [r"More in ", r"Ready to check", r"Frequently Asked Questions"]),
        ]:
            lines = grab(start, stops)
            if lines:
                insights.append(dict(title=title, lines=lines))

        recommendation = None
        rm = re.search(r"Our Recommendation\s+([A-Za-z]{3,20})", flat)
        if rm:
            recommendation = rm[1]
        analysis_date = None
        dm = re.search(r"Analysis Date\s+([A-Z][a-z]+ \d{1,2}, \d{4})", flat)
        if dm:
            analysis_date = dm[1]

        domain = (urlsplit(product.get("url", "")).hostname or "").removeprefix("www.")
        slug = re.sub(r"[^a-z0-9]+", "-", product["name"].lower()).strip("-")
        slug = (slug[:60].rsplit("-", 1)[0] if len(slug) > 60 else slug) or "report"
        return dict(asin=asin, domain=domain, title=product["name"], brand=None,
                    price=price[1] if price else None,
                    totalReviews=total, sampledReviews=sampled,
                    verifiedPct=None, trustScore=score, grade=grade,
                    verdictTitle=verdict_label,
                    verdictDesc=verdict_desc or f"Credora trust score is {score} out of 100.",
                    rawRating=float(ratings[1]) if ratings else None, adjRating=None,
                    breakdown=breakdown, dist=[], signals=signals,
                    pros=pros, cons=cons, samples=samples,
                    insights=insights, recommendation=recommendation, analysisDate=analysis_date,
                    source="Credora", sourceUrl="",
                    published=article.get("dateModified"))
    raise ValueError("No published trust report")


@lru_cache(maxsize=96)
def published_report(asin, cache_period):
    url = f"https://www.ratebud.ai/product/{asin}/report"
    for _ in range(3):
        response = requests.get(url, timeout=(2, 3), allow_redirects=False, headers=HEADERS)
        if not response.is_redirect:
            response.raise_for_status()
            return parse_report(response.content, asin)
        url = urljoin(url, response.headers["Location"])
        if not url.startswith(f"https://www.ratebud.ai/product/{asin}/"):
            break
    raise ValueError("Report unavailable")


def amazon_listing(asin, market):
    url = f"https://www.{market}/dp/{asin}"
    for _ in range(3):
        response = requests.get(url, timeout=(3, 5), allow_redirects=False,
                                headers=HEADERS)
        if not response.is_redirect:
            break
        url = urljoin(url, response.headers["Location"])
        target = urlsplit(url)
        if target.scheme != "https" or target.netloc not in {market, "www." + market}:
            raise ValueError("Marketplace redirect did not match")
    response.raise_for_status()
    soup = BeautifulSoup(response.content, "html.parser")

    def text(selector):
        element = soup.select_one(selector)
        return element.get_text(" ", strip=True) if element else ""

    title = text("#productTitle")
    sku = soup.select_one("input#ASIN")
    canonical = soup.select_one('link[rel="canonical"][href]')
    path_match = ASIN_PATH.search(urlsplit(canonical["href"]).path) if canonical else None
    product_asin = sku.get("value") if sku and sku.get("value") else path_match[1] if path_match else None
    if not title or product_asin != asin:
        raise ValueError("Product identity unavailable")
    store = text("#bylineInfo")
    brand = re.fullmatch(r"(?:Visit the (.+) Store|Brand:\s*(.+))", store, re.I)
    rating = re.search(r"([0-5](?:[.,]\d+)?)\s*(?:out of|von|sur|de)\s*5", text("#acrPopover .a-icon-alt"))
    count = re.search(r"\d[\d, .\u00a0]*", text("#acrCustomerReviewText"))
    price = text("#corePrice_feature_div .priceToPay .a-offscreen, "
                 "#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen, "
                 "#priceblock_dealprice, #priceblock_ourprice")
    total = int(re.sub(r"\D", "", count[0])) if count else None
    raw_rating = float(rating[1].replace(",", ".")) if rating else None
    html_text = response.content.decode("utf-8", "ignore")
    percentages = {int(star): int(p) for p, star in
                   re.findall(r"(\d{1,3})\s*percent of reviews have\s*([1-5])\s*stars?", html_text)}
    dist = [dict(star=star, raw=percentages[star])
            for star in (5, 4, 3, 2, 1) if star in percentages]
    signals = []
    if dist:
        signals.append(dict(name="Rating distribution", status="info",
                            detail=" · ".join(f"{d['star']}★ {d['raw']}%" for d in dist)
                                   + " of Amazon ratings."))
    if total is not None:
        signals.append(dict(name="Sample size", status="pass" if total >= 50 else "warn",
                            detail=f"{total:,} Amazon rating{'s' if total != 1 else ''}"
                                   + (" — small sample; interpret carefully." if total < 50 else ".")))
    five = next((d["raw"] for d in dist if d["star"] == 5), None)
    if five is not None and five >= 80:
        signals.append(dict(name="5-star concentration", status="warn",
                            detail=f"{five}% of ratings are 5★, which can indicate inflation — verify manually."))
    return dict(asin=asin, domain=market, title=title, brand=next(filter(None, brand.groups())) if brand else None,
                price=price or None, rawRating=raw_rating, totalReviews=total,
                listingDist=dist, listingSignals=signals,
                fetchedAt=datetime.now(UTC).isoformat(), listingUrl=url)


@app.post("/api/analyze")
def analyze():
    if request.headers.get("Origin") and request.headers["Origin"] not in LOCAL_ORIGINS:
        abort(403)
    payload = request.get_json()
    if not isinstance(payload, dict) or not isinstance(payload.get("url"), str):
        abort(400)
    try:
        return jsonify(lookup(payload["url"]))
    except ValueError:
        return jsonify(error="Unrecognized product link"), 422
    except LookupError:
        return jsonify(error="Amazon listing and published review report are unavailable."), 503


def lookup(url):
    try:
        asin, market = product_id(url)
    except (ValueError, requests.RequestException) as exc:
        raise ValueError("Unrecognized product link") from exc
    with ThreadPoolExecutor(max_workers=2) as workers:
        listing_job = workers.submit(amazon_listing, asin, market)
        grade_job = workers.submit(published_report, asin, int(time() // 900))
        try:
            listing = listing_job.result()
        except (KeyError, ValueError, requests.RequestException):
            listing = None
        try:
            report = grade_job.result()
            if report.get("domain") != market:
                report = None
        except (KeyError, ValueError, requests.RequestException):
            report = None
    if not listing and not report:
        raise LookupError("No live data")
    if not report:
        report = dict(trustScore=None, grade=None,
                      verdictTitle="Amazon listing only",
                      verdictDesc="No published credibility grade. Showing the Amazon listing and its rating breakdown; full review-text screening needs a published report.",
                      verifiedPct=None, adjRating=None, breakdown=None,
                      dist=(listing or {}).get("listingDist", []),
                      signals=(listing or {}).get("listingSignals", []),
                      pros=[], cons=[], samples=[],
                      sourceUrl=listing["listingUrl"] if listing else "")
    elif listing and listing.get("listingDist") and not report.get("dist"):
        report["dist"] = listing["listingDist"]
    source = "Amazon + Credora" if listing and report["grade"] else "Amazon" if listing else "Credora"
    result = dict(report)
    for key, value in (listing or {}).items():
        if value is not None:
            result[key] = value
    result.update(source=source, requestedDomain=market, url=f"https://www.{market}/dp/{asin}")
    result.pop("listingDist", None)
    result.pop("listingSignals", None)
    return result


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
