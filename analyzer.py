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
                          stream=True, timeout=2) as response:
            if not response.is_redirect:
                break
            url = urljoin(url, response.headers["Location"])
    raise ValueError("Product ASIN could not be resolved")


def parse_report(html, asin):
    soup = BeautifulSoup(html, "html.parser")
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
        score = int(props.get("Trust Score", "").rstrip("%"))
        grade = props.get("Trust Grade", "")
        if not 0 <= score <= 100 or grade not in {"A", "B", "C", "D", "F"}:
            break
        text = " ".join((soup.main or soup).stripped_strings)
        ratings = re.search(r"([0-5](?:\.\d+)?)\s*\(\s*([\d,]+) Amazon ratings", text)
        sample = re.search(r"Based on ([\d,]+) sampled reviews", text, re.I)
        price = re.search(r"Buy on Amazon\s+([^\s\d(]{1,4}\s?[\d.,]+)", text)
        domain = (urlsplit(product.get("url", "")).hostname or "").removeprefix("www.")
        signals = []
        for label in ["Review Content Quality", "Reviewer Credibility", "Review Velocity",
                      "Review Distribution", "Seller Reputation", "Product Consistency"]:
            metric = re.search(re.escape(label) + r"\s+(\d+)\s*% weight\s+(\d+)\s*/100", text)
            if metric:
                signals.append(dict(name=label, status="info",
                                    detail=f"{metric[2]}/100 · {metric[1]}% weight in the published score."))
        return dict(asin=asin, domain=domain, title=product["name"], brand=None,
                    price=price[1] if price else None,
                    totalReviews=int(ratings[2].replace(",", "")) if ratings else None,
                    sampledReviews=int(sample[1].replace(",", "")) if sample else None,
                    verifiedPct=None, trustScore=score, grade=grade, verdictTitle=f"RateBud grade {grade}",
                    verdictDesc=f"RateBud’s published review trust score is {score} out of 100.",
                    rawRating=float(ratings[1]) if ratings else None, adjRating=None,
                    breakdown=None, dist=[], signals=signals, pros=[], cons=[], samples=[],
                    source="RateBud", sourceUrl=f"https://www.ratebud.ai/product/{asin}",
                    published=article.get("dateModified"))
    raise ValueError("No published trust report")


@lru_cache(maxsize=96)
def published_report(asin, cache_period):
    url = f"https://www.ratebud.ai/product/{asin}"
    for _ in range(3):
        response = requests.get(url, timeout=(2, 3), allow_redirects=False)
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
                                headers={"Accept-Language": "en-US,en;q=0.8"})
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
    return dict(asin=asin, domain=market, title=title, brand=next(filter(None, brand.groups())) if brand else None,
                price=price or None, rawRating=float(rating[1].replace(",", ".")) if rating else None,
                totalReviews=int(re.sub(r"\D", "", count[0])) if count else None,
                fetchedAt=datetime.now(UTC).isoformat(), listingUrl=url)


@app.post("/api/analyze")
def analyze():
    if request.headers.get("Origin") and request.headers["Origin"] not in LOCAL_ORIGINS:
        abort(403)
    payload = request.get_json()
    if not isinstance(payload, dict) or not isinstance(payload.get("url"), str):
        abort(400)
    try:
        asin, market = product_id(payload["url"])
    except (ValueError, requests.RequestException):
        return jsonify(error="Unrecognized product link"), 422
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
        return jsonify(error="Amazon listing and published review report are unavailable."), 503
    if not report:
        report = dict(trustScore=None, grade=None, verdictTitle="No published grade",
                      verdictDesc="A RateBud grade is unavailable for this product and marketplace.",
                      verifiedPct=None, adjRating=None, breakdown=None, dist=[], signals=[],
                      pros=[], cons=[], samples=[], sourceUrl=listing["listingUrl"])
    source = "Amazon + RateBud" if listing and report["grade"] else "Amazon" if listing else "RateBud"
    return jsonify({**report, **(listing or {}), "source": source, "requestedDomain": market,
                    "url": f"https://www.{market}/dp/{asin}"})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
