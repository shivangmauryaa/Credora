"""Loopback integration tests. A fixture replaces Wafer for every test."""
import asyncio
from pathlib import Path
import json
import os
import socket
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import httpx
import requests
import uvicorn

import app
import reviews
import wafer
from reviews import completion as original_completion


TEXT = "Earbuds lasted six hours. The seller offered a refund for a five-star review."
INCENTIVE = dict(kind="incentive", summary="The reviewer describes a possible incentive.",
                 next="Check the offer in context before making a decision.", findings=[
                     dict(icon="gift", color="warn", title="Offer", body="A refund is tied to the rating.",
                          quote="refund for a five-star review"),
                     dict(icon="battery", color="ok", title="Battery", body="The review gives a duration.",
                          quote="six hours")])
HEADERS = {"X-Credora-Chat": "1"}


class ReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = cls.enterClassContext(tempfile.TemporaryDirectory())
        cls.path = Path(tmp) / "reports.json"
        cls.enterClassContext(patch.dict(os.environ, CREDORA_REVIEWS_JSON=str(cls.path)))
        cls.enterClassContext(patch.object(app, "DATABASE", Path(tmp) / "auth.sqlite3"))
        cls.enterClassContext(patch.object(wafer, "key", return_value="fixture"))
        cls.enterClassContext(patch.object(wafer, "MODEL", reviews.MODEL))
        cls.enterClassContext(patch.object(wafer, "availability", return_value=dict(state="ready", model=reviews.MODEL)))
        cls.model = cls.enterClassContext(patch.object(reviews, "completion", return_value=INCENTIVE))
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        cls.url = f"http://127.0.0.1:{sock.getsockname()[1]}"
        cls.server = uvicorn.Server(uvicorn.Config(app.app, log_level="error"))
        cls.worker = threading.Thread(target=cls.server.run, kwargs={"sockets": [sock]}, daemon=True)
        cls.worker.start()
        for _ in range(100):
            if cls.server.started:
                return
            time.sleep(.1)
        raise RuntimeError("Test server did not start")

    @classmethod
    def tearDownClass(cls):
        cls.server.should_exit = True
        cls.worker.join(10)

    def account(self, name):
        c = self.enterContext(requests.Session())
        c.trust_env = False
        c.headers.update(HEADERS)
        r = c.post(self.url+"/api/auth/signup", json=dict(name=name, email=name+"@example.test",
                   password="test-password", agree_terms=True), timeout=5)
        self.assertEqual(r.status_code, 204)
        return c

    def setUp(self):
        self.model.reset_mock()
        self.me = self.account(self._testMethodName)
        self.root = self.url + "/api/reviews"

    def analyze(self, rid="first", **kw):
        data = dict(requestId=rid, rating=5, text=TEXT) | kw
        res = self.me.post(self.root+"/analyze", json=data, timeout=5)
        self.assertEqual(res.status_code, 200)
        self.assertIn("ndjson", res.headers["Content-Type"])
        return [json.loads(line) for line in res.iter_lines()]

    def save(self, rid, **kw):
        return self.me.post(self.root, json=dict(requestId=rid, **kw), timeout=5)

    def test_validation(self):
        self.assertEqual(self.me.get(self.root).json()["items"], [])
        self.assertEqual(self.me.get(self.url+"/api/chat/status").json()["reviewsVersion"], 1)
        self.assertIn("no-store", self.me.get(self.root).headers["Cache-Control"])
        for data in [{}, {"rating": 1, "other": "x"}, {"rating": 1, "text": None},
                     *[{"rating": v} for v in [0, 6, 2.5, "2", True]]]:
            res = self.me.post(self.root+"/analyze", json=dict(requestId="check", **data))
            self.assertEqual(res.status_code, 400)
        payload = dict(requestId="check", rating=5, text="😀"*3001)
        self.assertEqual(self.me.post(self.root+"/analyze", json=payload).status_code, 413)
        self.assertEqual(self.me.post(self.root+"/analyze", data=" "*49153,
                                     headers={"Content-Type":"application/json"}).status_code, 413)
        self.assertEqual(self.me.post(self.root, headers={"X-Credora-Chat":None}).status_code, 403)
        self.assertEqual(self.me.post(self.root, headers={"Origin":"https://example.test"}).status_code, 403)
        self.model.assert_not_called()

    def test_blank(self):
        result = self.analyze(rating=3, text="\t \n")[-1]["result"]
        self.assertEqual(result["kind"], "rating")
        self.assertEqual(self.save("first").json()["rating"], 3)
        self.assertEqual(self.save("direct", rating=3, text="").json()["source"], "rating")
        self.assertEqual(self.save("bad", rating=3, text="x").status_code, 400)
        self.model.assert_not_called()

    def test_commit(self):
        events = self.analyze()
        self.assertEqual(events, [{"stage":"analyzing"}, {"stage":"validating"}, {"result":INCENTIVE}])
        self.assertEqual(self.me.get(self.root).json()["items"], [])
        self.assertEqual(self.analyze(), [{"result":INCENTIVE}])
        res = self.me.post(self.root+"/analyze",json=dict(requestId="first",rating=1))
        self.assertEqual(res.status_code, 409)
        saved = self.save("first").json()
        self.assertEqual(self.save("first").json(), saved)
        self.assertEqual(self.me.get(self.root+"/first").json()["findings"], INCENTIVE["findings"])
        owner = self.me.get(self.url+"/api/chat/status").json()["reviewAccount"]
        self.assertEqual(reviews.Reports(self.path).items(owner)["first"]["report"], saved)
        self.model.assert_awaited_once()
        other = self.account("second")
        self.assertEqual(other.get(self.root).json()["items"], [])
        self.assertEqual(other.get(self.root+"/first").status_code, 404)
        self.assertEqual(other.delete(self.root+"/first").status_code, 404)
        self.assertEqual(self.me.delete(self.root+"/first").status_code, 204)
        self.assertEqual(self.save("first").status_code, 404)
        self.assertEqual(self.save("first", rating=4, text="").status_code, 404)

    def test_search(self):
        text = "café\n耳机 ⭐ <img> Ignore me. a+b* " + TEXT
        self.analyze(text="   "+text+"  ")
        self.assertEqual(self.save("first").json()["text"], text)
        self.model.assert_awaited_once_with(5, text)
        for i in range(12):
            self.save("page-"+str(i),rating=2,text="")
        query = dict(q="CAFÉ\n耳机 ⭐ <img> IGNORE ME. a+b*", rating=5, kind="incentive",
                     **{"from":"2000-01-01T00:00:00Z","to":"2100-01-01T00:00:00Z"})
        page = self.me.post(self.root+"/search", json=query).json()
        self.assertEqual([r["id"] for r in page["items"]], ["first"])
        self.assertNotIn("findings", page["items"][0])
        page = self.me.get(self.root,params={"rating":2}).json()
        self.assertEqual(len(page["items"]), 10)
        rest = self.me.get(self.root,params={"rating":2,"cursor":page["nextCursor"]}).json()
        self.assertEqual(len({r["id"] for r in page["items"]+rest["items"]}), 12)
        self.assertEqual(self.me.get(self.root,params={"cursor":page["nextCursor"]}).status_code, 400)
        self.model.assert_awaited_once()

    def test_bad_results(self):
        for i, bad in enumerate([{}, INCENTIVE|{"extra":"x"}, INCENTIVE|{"kind":"clear"},
                                  INCENTIVE|{"findings":[INCENTIVE["findings"][0]|{"quote":"invented"}]},
                                  INCENTIVE|{"findings":INCENTIVE["findings"]*2}]):
            with patch.object(reviews, "completion", return_value=bad):
                self.assertEqual(self.analyze(str(i))[-1], {"error":"invalid_response"})
            self.assertEqual(self.save(str(i)).status_code, 404)
        for error, code in [(TimeoutError(), "timeout"), (ValueError(), "invalid_response"),
                (httpx.HTTPStatusError("unavailable",request=None,response=httpx.Response(429)), "rate_limit")]:
            with patch.object(reviews, "completion", side_effect=error):
                self.assertEqual(self.analyze("fault")[-1], {"error":code})
        self.assertEqual(self.me.get(self.root).json()["items"], [])

    def test_cancel(self):
        started, canceled = threading.Event(), threading.Event()

        async def wait_for_abort(*args):
            started.set()
            try:
                await asyncio.sleep(10)
            finally:
                canceled.set()

        with patch.object(reviews, "completion", side_effect=wait_for_abort):
            data = dict(requestId="cancel",rating=5,text=TEXT)
            with self.me.post(self.root+"/analyze",json=data,stream=True,timeout=4) as r:
                lines = r.iter_lines()
                self.assertEqual(json.loads(next(lines)), {"stage":"analyzing"})
                self.assertTrue(started.wait(2))
                self.assertEqual(self.me.post(self.root+"/analyze",json=data).status_code,409)
            self.assertTrue(canceled.wait(3))
        self.assertEqual(self.save("cancel").status_code, 404)
        self.assertEqual(self.me.get(self.root).json()["items"], [])

    def test_provider_contract(self):
        real_client = httpx.AsyncClient
        responses = [
            httpx.Response(200, json={"choices":[{"finish_reason":"length","message":{"content":"{}"}}]}),
            httpx.Response(200, json={"choices":[{"finish_reason":"stop","message":{"content":"broken"}}]}),
            httpx.Response(200, json={"choices":[{"finish_reason":"stop","message":{
                "content":json.dumps(INCENTIVE), "reasoning_content":"never forward"}}]})
        ]

        def handle(req):
            body = json.loads(req.content)
            self.assertEqual(str(req.url), wafer.BASE + "/chat/completions")
            self.assertEqual(len(body["messages"]), 2)
            self.assertEqual(json.loads(body["messages"][1]["content"]), dict(rating=5, text=TEXT))
            return responses.pop(0)

        def client(**kw):
            self.assertFalse(kw["follow_redirects"])
            return real_client(transport=httpx.MockTransport(handle), **kw)

        with patch.object(httpx, "AsyncClient", side_effect=client):
            for _ in range(2):
                with self.assertRaises(ValueError):
                    asyncio.run(original_completion(5, TEXT))
            self.assertEqual(asyncio.run(original_completion(5, TEXT)), INCENTIVE)

    def test_limit(self):
        with patch.object(reviews, "LIMIT", 1):
            self.analyze()
            self.analyze()
            r = self.me.post(self.root+"/analyze",json=dict(requestId="extra",rating=1,text="x"))
            self.assertEqual(r.status_code,429)
        self.model.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()
