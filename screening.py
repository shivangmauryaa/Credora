"""Train with python screening.py [CSV path]. Inference never uses an uploaded label."""
import csv
import hashlib
import json
import os
import re
import sys
from collections import Counter
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy.special import expit
from sklearn.feature_extraction.text import TfidfVectorizer

ROOT = Path(__file__).resolve().parent
ARTIFACT = ROOT / "review-model.npz"
SIGNALS = ["Duplicate text", "Incentive language", "Repetitive praise", "Rating mismatch",
           "Promotional wording", "Repeated punctuation", "Generated-text pattern"]
WEIGHTS = [70, 80, 50, 55, 25, 15]
POS = re.compile(r"\b(excellent|amazing|love|great|perfect|happy|good|clear|best|wonderful|recommend|pleased)\b")
NEG = re.compile(r"\b(worst|awful|refund|terrible|poor|broken|hate|bad|disappointed|unhappy|failed|stopped|defective)\b")
INCENTIVE = re.compile(r"cashback|cash back|in exchange for|gift card|free (sample|product)|paid to review|for a review|कैशबैक")
# Match the MVP language clues against the original script, before stripping marks.
REWARD = re.compile(r"cash\s?back|कैशबैक|कॅशबॅक|पैसे|₹\s?\d+|गिफ्ट|கேஷ்பேக்|கேஷ்பாக்|క్యాష్‌? ?బ్యాక్|ক্যাশব্যাক|free gift|voucher|gift card|rebate")
REQUEST = re.compile(r"review|rating|(?:5|five)\s*[- ]?(?:stars?|स्टार)|रिव्यू|रेटिंग|समीक्षा|ஸ்டார்|மதிப்புரை|రివ్యూ|స్టార్|রিভিউ|স্টার")
NO_REWARD = re.compile(r"\bno (?:gift|cashback|reward|incentive)|नहीं मिला")
REGIONAL_NEG = re.compile(r"kharab|bekar|bakwaas|not good|not satisfied|खराब|बेकार|बुरा|वाईट|निराश|மோச|சரியில்லை|చెత్త|బాగోలేదు|খারাপ|বাজে|acch?a nahi|achha nahi|अच्छा नहीं|चांगले नाही")
REGIONAL_POS = re.compile(r"acch?a|achha|badiya|mast hai|अच्छ|बढ़िया|चांगल|उत्तम|அருமை|நல்ல|బాగుంది|మంచి|ভালো|ভাল")
PROMO = re.compile(r"must buy|buy (now|this)|everyone should|highly recommended|best (product|purchase) ever|five stars only")


def normalize(text):
    return re.sub(r"[\W_]+", " ", text.lower()).strip()


def fingerprint(text):
    return hashlib.sha256(normalize(text).encode()).hexdigest()


def vectorizer(**params):
    return TfidfVectorizer(ngram_range=(1, 2), min_df=3, max_features=65000, sublinear_tf=True,
                           token_pattern=r"(?u)\b\w+\b|[!?]+", **params)


def train(path):
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
    from sklearn.model_selection import GroupKFold
    from threadpoolctl import threadpool_limits

    texts, labels = [], []
    with path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            text = row["text_"].strip()
            if text and row["label"] in {"CG", "OR"}:
                texts.append(text)
                labels.append(int(row["label"] == "CG"))
    groups = np.array([fingerprint(t) for t in texts])
    x, y = np.array(texts, dtype=object), np.array(labels)
    probabilities = np.zeros(len(x))

    def fit(train_x, train_y):
        v = vectorizer()
        model = LogisticRegression(C=6, max_iter=350, random_state=42)
        model.fit(v.fit_transform(train_x), train_y)
        return v, model

    # Exact normalized duplicates must be in the same fold. The shipped CSV gets
    # held-out predictions, including when imported later by an analyst.
    with threadpool_limits(limits=2):
        folds = GroupKFold(n_splits=5, shuffle=True, random_state=42)
        for i, (tr, test) in enumerate(folds.split(x, y, groups), 1):
            v, model = fit(x[tr], y[tr])
            probabilities[test] = model.predict_proba(v.transform(x[test]))[:, 1]
            print("Completed fold", i, flush=True)
        v, model = fit(x, y)
    pred = probabilities >= .5
    p, r, f1, _ = precision_recall_fscore_support(y, pred, average="binary")
    report = dict(model="TF-IDF + logistic regression", trainedAt=datetime.now(UTC).isoformat(),
                  reviews=len(y), generated=int(y.sum()), original=int(len(y)-y.sum()),
                  features=len(v.vocabulary_), folds=5, groups=len(set(groups)),
                  validation="5-fold cross-validation grouped by normalized review text",
                  positive="CG", accuracy=accuracy_score(y, pred), precision=p, recall=r, f1=f1,
                  matrix=confusion_matrix(y, pred, labels=[0, 1]).tolist(),
                  sourceSha256=hashlib.sha256(path.read_bytes()).hexdigest())
    print(json.dumps(report, indent=2))
    temp = ARTIFACT.with_suffix(".tmp.npz")
    np.savez_compressed(temp, features=v.get_feature_names_out().astype(str), idf=v.idf_,
                        weights=model.coef_[0], bias=model.intercept_[0], groups=groups,
                        held_out=probabilities, metrics=json.dumps(report))
    os.replace(temp, ARTIFACT)


@lru_cache(maxsize=1)
def classifier():
    with np.load(ARTIFACT, allow_pickle=False) as m:
        v = vectorizer(vocabulary=m["features"].tolist())
        v.idf_ = m["idf"]
        return v, m["weights"], float(m["bias"]), dict(zip(m["groups"].tolist(), m["held_out"].tolist())), json.loads(str(m["metrics"]))


def assess(rows, duplicates=None):
    v, weights, bias, held, _ = classifier()
    counts = duplicates if duplicates is not None else Counter(fingerprint(r["text"]) for r in rows)
    for offset in range(0, len(rows), 1024):
        batch = rows[offset:offset+1024]
        matrix = v.transform(r["text"] for r in batch)
        scores = expit(matrix @ weights + bias)
        for row, probability, features in zip(batch, scores, matrix.getnnz(axis=1)):
            text, rating = row["text"], row.get("rating")
            key, words = fingerprint(text), normalize(text)
            positive, negative = bool(POS.search(words)), bool(NEG.search(words))
            raw = text.lower()
            if REGIONAL_NEG.search(raw):
                negative, positive = True, False
            elif REGIONAL_POS.search(raw):
                positive = True
            incentive = (INCENTIVE.search(raw) or (REWARD.search(raw) and REQUEST.search(raw))) and not NO_REWARD.search(raw)
            tone = "Mixed" if positive and negative else "Positive" if positive else "Negative" if negative else "Neutral"
            praise = re.findall(r"\b(amazing|perfect|best|excellent|great|love)\b", words)
            flags = [counts.get(key, 0) > 1 and words, incentive, len(praise) > len(set(praise)),
                     rating and ((rating < 3 and tone == "Positive") or (rating > 3 and tone == "Negative")),
                     PROMO.search(words), re.search(r"[!?]{3,}", text)]
            rule_score = min(100, sum(w for w, flag in zip(WEIGHTS, flags) if flag))
            # Truncate below 50 so the integer threshold agrees with the classification.
            ml = int(100 * held.get(key, probability)) if features else None
            flags.append(ml is not None and ml >= 50)
            row.update(tone=tone, tags=[s for s, flag in zip(SIGNALS, flags) if flag],
                       ruleScore=rule_score, generatedScore=ml, score=max(rule_score, ml or 0))
    return rows


if __name__ == "__main__":
    train(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "fake reviews dataset.csv")
