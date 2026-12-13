"""Run with python -m unittest test_backend. Uses a temporary database and loopback port."""
import json
import socket
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from pathlib import Path

import requests
import uvicorn

import app
import wafer

CSV = """text_,rating,label,seller,reviewer_id,product,timestamp
"Excellent!!! I got a gift card for a review",5,OR,North,Andrea,Lamp,2025-05-03
"Excellent!!! I got a gift card for a review",5,CG,North,Ahmed,Lamp,2025-05-02
"The plug came apart after a week",2,OR,South,Andrea,Cable,2025-01-01
,5,CG,West,Anon,Missing,
"""


class WorkspaceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Tests never consume the configured Wafer account or send test data.
        cls.enterClassContext(patch("wafer.key", return_value=""))
        cls.tmp = tempfile.TemporaryDirectory()
        cls.old = app.DATABASE
        app.DATABASE = Path(cls.tmp.name) / "trial.sqlite3"
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        cls.url = f"http://127.0.0.1:{sock.getsockname()[1]}"
        cls.server = uvicorn.Server(uvicorn.Config(app.app, log_level="error"))
        cls.worker = threading.Thread(target=cls.server.run, kwargs={"sockets":[sock]}, daemon=True)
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
        app.DATABASE = cls.old
        cls.tmp.cleanup()

    def call(self, client, method, path, code=200, **kwargs):
        response = client.request(method, self.url + path, allow_redirects=False, timeout=35, **kwargs)
        self.assertEqual(response.status_code, code, f"{method} {path}: {response.text[:240]}")
        if response.headers.get("Content-Type", "").startswith("application/json"):
            return response.json()
        return response

    def account(self, name):
        client = requests.Session()
        client.trust_env = False
        self.addCleanup(client.close)
        self.call(client,"POST","/api/auth/signup",204,json={
            "name":name,"email":name+"@example.test","password":"Temporary-only-123","agree_terms":True})
        return client

    def test_landing_and_access(self):
        with requests.Session() as guest:
            self.call(guest,"GET","/api/workspace",401)
            self.call(guest,"GET","/dashboard",303)
            self.assertIn('href="/home"', self.call(guest,"GET","/").text)
            self.assertIn('href="/sign-in"', self.call(guest,"GET","/home").text)
            self.assertIn('id="loginForm"', self.call(guest,"GET","/sign-in").text)
        c = self.account("Visitor")
        for path in ("/","/home","/index.html","/home.html"):
            self.call(c,"GET",path)
        for path in ("/sign-in","/login"):
            self.assertEqual(self.call(c,"GET",path,303).headers["Location"], "/dashboard")
        self.call(c,"GET","/dashboard")
        self.call(c,"POST","/api/auth/logout",303)
        self.call(c,"GET","/api/workspace",401)

    def test_phone_uses_full_site(self):
        import os
        phone = {"User-Agent": "Mozilla/5.0 (iPhone) Mobile Safari"}
        with requests.Session() as guest, patch.dict(os.environ, CREDORA_UI="mobile"):
            guest.trust_env = False
            for alias in ("/mobile", "/mobile/", "/mobile/index.html"):
                self.assertEqual(self.call(guest, "GET", alias, 303, headers=phone).headers["Location"], "/")
            for url, file in (("/", "index.html"), ("/home", "home.html"), ("/login", "sign-in.html")):
                self.assertEqual(self.call(guest, "GET", url, headers=phone).content, (app.ROOT / file).read_bytes())
            self.assertEqual(self.call(guest, "GET", "/dashboard", 303, headers=phone).headers["Location"], "/sign-in")
            user = self.account("Phone")
            shell = self.call(user, "GET", "/dashboard").text
            for path in app.ROUTES.values():
                self.assertEqual(self.call(user, "GET", path, headers=phone).text, shell, path)

    def test_review_workspace(self):
        with requests.Session() as guest:
            guest.trust_env = False
            for path in ("/review-analyzer", "/review-analyzer/", "/review-analyzer/index.html"):
                shell = self.call(guest, "GET", path)
                self.assertEqual(shell.headers["Cache-Control"], "no-store")
                self.assertIn('id="sidebar"', shell.text)
                self.assertIn('id="tabs"', shell.text)
                self.assertIn('data-account=""', shell.text)
            self.call(guest, "GET", "/review-analyzer?classic=1", 303)
            self.call(guest, "GET", "/api/reviews", 401)
            panel = self.call(guest, "GET", "/review-analyzer?panel=1")
            self.assertEqual(panel.headers["X-Frame-Options"], "SAMEORIGIN")
            self.assertIn('id="openHistory"', panel.text)
            self.assertNotIn('id="sidebar"', panel.text)
            self.call(guest, "GET", "/workspace/review.css")
        user = self.account("ReviewUser")
        for path in ("/review-analyzer", "/review-analyzer?classic=1"):
            page = self.call(user, "GET", path)
            self.assertIn('data-name="ReviewUser"', page.text)
            self.assertNotIn('data-account=""', page.text)

    def test_bulk_history_and_row_details(self):
        with requests.Session() as guest:
            guest.trust_env = False
            self.call(guest, "GET", "/bulk-analysis", 303)
            self.call(guest, "GET", "/api/bulk-runs", 401)
        user = self.account("Bulk")
        other = self.account("Separate")
        page = self.call(user, "GET", "/bulk-analysis")
        self.assertIn('/workspace/bulk.js', page.text)
        self.assertIn('/workspace/bulk.css', page.text)
        self.assertEqual(self.call(user, "GET", "/api/bulk-runs"), [])
        data = ('comment,stars,label\n"Nice, very nice!",5,OR\n'
                'Invalid rating,9,CG\n,2,OR\nExtra,5,CG,another field\n'
                '"Nice, very nice!",5,CG\n"Two\nlines",4,OR\n')
        upload = self.call(user, "POST", "/api/datasets", 201, data=data.encode(),
                           params={"name": "File.csv", "run": "test-import",
                                   "mapping": json.dumps({"text": 0, "rating": 1})})
        path = "/api/datasets/" + str(upload["id"])
        self.assertEqual((upload["imported"], upload["skipped"]), (3, 3))
        rows = self.call(user, "GET", path + "/reviews")["rows"]
        self.assertEqual([r["id"] for r in rows], ["R-00001", "R-00005", "R-00006"])
        self.assertEqual(rows[-1]["text"], "Two\nlines")
        run, = self.call(user, "GET", "/api/bulk-runs")
        self.assertEqual(sum(run["counts"]), upload["flagged"])
        self.assertEqual(run["counts"][0], 2)
        self.assertTrue(run["hasIssues"])
        issues = self.call(user, "GET", path + "/skipped")
        self.assertEqual([r["row"] for r in issues], [2, 3, 4])
        self.assertEqual(self.call(other, "GET", "/api/bulk-runs"), [])
        self.call(other, "GET", path + "/skipped", 404)
        # Simulate a dataset imported before the summary table existed.
        conn = app.connect()
        try:
            with conn:
                conn.execute("DELETE FROM bulk_runs WHERE dataset=?", (upload["id"],))
        finally:
            conn.close()
        original, = self.call(user, "GET", "/api/bulk-runs")
        self.assertEqual(original["counts"], run["counts"])
        self.assertFalse(original["hasIssues"])
        self.assertEqual(original["skipped"], 3)
        self.call(user, "DELETE", path, headers={"If-Match": "0"})
        self.assertEqual(self.call(user, "GET", "/api/bulk-runs"), [])
        self.call(user, "GET", path + "/skipped", 404)

    def test_mvp_services(self):
        with requests.Session() as guest:
            self.call(guest, "GET", "/api/capabilities", 401)
            self.call(guest, "POST", "/api/screen", 401, json={})
        c = self.account("Tools")
        headers = {"X-Credora-Chat": "1"}
        self.call(c, "POST", "/api/screen", 403, json={})
        config = self.call(c, "GET", "/api/capabilities")
        self.assertTrue(config["local"])
        self.assertFalse(config["ai"])
        self.call(c, "POST", "/api/screen", 400, headers=headers, json={"reviews":[]})
        results = self.call(c, "POST", "/api/screen", headers=headers,
                            json={"reviews":[{"text":"Great fit", "rating":5}]*2})
        self.assertEqual((results["total"], results["flagged"]), (2, 2))
        self.call(c, "POST", "/api/translate", 503, headers=headers, json={"text":"Review"})
        self.call(c, "POST", "/api/product", 400, headers=headers, json={"url":"invalid"})
        self.call(c, "POST", "/api/ocr", 415, headers=headers, json={})

    def test_mvp_evidence(self):
        c = self.account("Evidence")
        csv = ("text,rating,model,variant,launch_date,product_url,review_id,timestamp,label\n"
               "खराब सामान,5,A,B,2026-12-05,https://www.amazon.in/dp/B0D4J43VRF,r1,2026-12-04T12:00:00Z,1\n"
               "रेटिंग के लिए पैसे,5,A,A,,,r2,2026-12-04T00:25:00+05:30,0\n"
               "No gift card for a review,4,A,A,,,r3,,1\n")
        data = self.call(c, "POST", "/api/datasets?name=labels.csv", 201, data=csv.encode())
        path = f'/api/datasets/{data["id"]}'
        a,b,d = self.call(c, "GET", path + "/reviews")["rows"]
        self.assertEqual((a["row"], a["model"], a["variant"], a["truth"], a["sourceId"]), (1,"A","B","1","r1"))
        self.assertEqual(a["timestamp"], "2026-12-04T12:00:00Z")
        self.assertEqual(b["date"], "2026-12-03")
        self.assertIn("Rating mismatch", a["tags"])
        self.assertIn("Incentive language", b["tags"])
        self.assertNotIn("Incentive language", d["tags"])
        case = {"subject":"Variants", "reason":"Check selected evidence", "rowNumbers":[1,4]}
        self.call(c, "POST", path + "/cases", 422, headers={"If-Match":"0"}, json=case)
        case["rowNumbers"] = [1,3]
        state = self.call(c, "POST", path + "/cases", 201, headers={"If-Match":"0"}, json=case)
        self.call(c, "PATCH", path + "/cases/" + state["ref"], headers={"If-Match":"1"},
                  json={"action":"report", "observations":"Inspected", "next":"Monitor the next import"})
        saved = self.call(c, "GET", "/api/workspace")["state"]["cases"][0]
        self.assertEqual(saved["rowNumbers"], [1,3])
        self.assertEqual(saved["observations"], "Inspected")

    def test_import_and_investigation(self):
        c = self.account("Analyst")
        self.call(c,"GET","/api/workspace")
        self.call(c,"POST","/api/datasets?name=bad.csv",422,data=b"label,rating\nCG,5")
        data = self.call(c,"POST","/api/datasets?name=goods.csv",201,data=CSV.encode())
        self.assertEqual((data["imported"],data["skipped"]),(3,1))
        path = "/api/datasets/"+str(data["id"])
        rows = self.call(c,"GET",path+"/reviews")["rows"]
        self.assertEqual(rows[0]["score"],rows[1]["score"])
        self.assertIn("Duplicate text", rows[0]["tags"])
        self.assertNotIn("label",rows[0])
        self.assertEqual(rows[0]["reviewer"],rows[2]["reviewer"])
        self.assertNotIn("Andrea",str(rows))
        first = self.call(c,"POST",path+"/analyze",json={"text":rows[0]["text"]})
        self.assertEqual(first["matches"],2)
        self.assertGreaterEqual(first["score"],80)
        self.call(c,"PUT",path+"/reviews/R-00001",428,json={"decision":"Confirm suspicious"})
        def change(route, result, method="POST", **values):
            return self.call(c,method,path+route,result,json=values,headers={"If-Match":str(self.version)})
        self.version=0
        change("/entities",200,action="watch",name="North")
        change("/settings",409,"PATCH",threshold=80)
        self.version=1
        change("/reviews/R-00001",200,"PUT",decision="Escalate to senior auditor",note="Check this")
        self.version=2
        change("/cases/CASE-101",200,"PATCH",action="evidence",text="Receipt")
        self.version=3
        change("/cases/CASE-101",200,"PATCH",action="clear")
        self.version=4
        change("/audits",200,filters={"period":"7 days"})
        self.version=5
        change("/settings",200,"PATCH",threshold=70)
        self.call(c,"POST",path+"/chat",json={"question":"Compare ratings"})
        state=self.call(c,"GET","/api/workspace")
        self.assertEqual(state["active"],data["id"])
        through=state["state"]["log"][0]["id"]
        self.call(c,"POST",path+"/notifications/read?through="+str(through))
        self.call(c,"PATCH","/api/preferences",json={"dark":True,"hidden":[1,2]})
        self.call(c,"POST","/api/auth/logout",303)
        self.call(c,"POST","/api/auth/login",204,json={"email":"analyst@example.test","password":"Temporary-only-123"})
        state=self.call(c,"GET","/api/workspace")
        self.assertTrue(state["state"]["read"])
        self.assertEqual(state["prefs"]["hidden"],[1,2])
        self.assertTrue(state["prefs"]["dark"])
        self.assertEqual(state["active"],data["id"])
        self.assertEqual(len(state["chats"]),1)
        self.assertEqual(len(state["analyses"]),1)
        self.assertEqual(state["state"]["threshold"],70)
        self.assertEqual(state["state"]["watch"],["North"])
        self.assertEqual(state["state"]["cases"][0]["status"],"Cleared")
        self.assertEqual(state["state"]["docs"][0]["text"],"Receipt")
        self.assertEqual(state["state"]["jobs"][0]["n"],2)
        report=self.call(c,"POST",path+"/report",json={"subject":"North"})
        self.assertEqual(report["summary"]["count"],1)
        self.assertEqual(self.call(c,"GET",path+"/reviews")["rows"][0]["decision"],"Mark as likely genuine")
        self.call(c,"DELETE",path,headers={"If-Match":"6"})
        self.call(c,"GET",path+"/reviews",404)
        self.assertEqual(len(self.call(c,"GET","/api/workspace")["datasets"]),1)

    def test_wafer_context_and_fallback(self):
        c = self.account("Assistant")
        root = self.call(c, "GET", "/api/workspace")
        path = "/api/datasets/" + str(root["active"])
        with patch("wafer.key", return_value="unit-test"), patch("wafer._request") as send:
            send.return_value = ({"choices":[{"message":{"content":"Check the evidence."},
                                              "finish_reason":"stop"}]}, "ok")
            self.call(c,"POST",path+"/analyze",json={"text":"SAMPLEPRIVATE Excellent!!!"})
            self.assertNotIn("SAMPLEPRIVATE", str(send.call_args))
            response = self.call(c,"POST",path+"/chat",json={"question":"Help with a lamp",
                                                            "attachment":"SAMPLEPRIVATE Fantastic!"})
            self.assertEqual(response["aiStatus"],"ok")
            self.assertNotIn("SAMPLEPRIVATE", str(send.call_args))
            self.call(c,"POST",path+"/chat",json={"question":"Tell me more","thread":response["thread"]})
            self.assertIn("Check the evidence.", str(send.call_args))
            self.assertNotIn("SAMPLEPRIVATE", str(send.call_args))
            send.return_value = ({}, "http_429")
            fallback=self.call(c,"POST",path+"/chat",json={"question":"Summary"})
            self.assertEqual(fallback["aiStatus"],"http_429")
            self.assertIn("Local analysis",fallback["label"])
            self.assertNotIn("Check the evidence.", str(send.call_args))
            send.return_value=({"choices":[{"finish_reason":"length","message":{"content":"Partial"}}]},"ok")
            self.assertEqual(wafer.generate("review",{}), ("","incomplete"))

    def test_streaming_chat(self):
        with requests.Session() as guest:
            self.call(guest, "GET", "/api/chat/status", 401)
        c = self.account("Stream")
        dataset = self.call(c, "POST", "/api/datasets?name=Demo.csv", 201, data=CSV.encode())["id"]
        path = f"/api/datasets/{dataset}/chat/stream"

        def send(**params):
            response = self.call(c, "POST", path, json={"question":"Compare ratings", **params})
            return [json.loads(line) for line in response.iter_lines() if line]

        with patch("wafer.key", return_value="test"), patch("wafer.requests.post") as post:
            server = post.return_value.__enter__.return_value
            server.status_code = 200
            server.iter_lines.return_value = [
                b'data: {"choices":[{"delta":{"reasoning_content":"private"}}]}',
                b'data: {"choices":[{"delta":{"content":"First "}}]}',
                b'data: {"choices":[{"delta":{"content":"reply"},"finish_reason":"stop"}]}',
                b'data: [DONE]']
            events = send()
            self.assertEqual(events[:-1], [{"text":"First "},{"text":"reply"}])
            self.assertEqual(events[-1]["answer"],"First reply")
            self.assertNotIn("retained",post.call_args.kwargs["json"]["messages"][-1]["content"])
            thread, old = events[-1]["thread"], events[-1]["exchangeId"]
            updated = send(thread=thread, replaceId=old, includeSummary=True)[-1]
            self.assertTrue(updated["done"])
            context = post.call_args.kwargs["json"]["messages"][-1]["content"]
            self.assertIn("retained",context)
            self.assertNotIn("Andrea",context)
            self.assertNotIn("gift card",context)
            self.assertNotEqual(updated["exchangeId"],old)
            saved = self.call(c,"GET","/api/workspace")["chats"]
            self.assertEqual(len(saved),1)
            self.call(c,"POST",path,409,json={"question":"Compare ratings","thread":thread,"replaceId":old})
            server.iter_lines.return_value = [b'data: {"choices":[{"delta":{"content":"incomplete"}}]}']
            self.assertEqual(send()[-1]["error"],"interrupted")
            self.assertEqual(len(self.call(c,"GET","/api/workspace")["chats"]),1)
            server.status_code = 429
            self.assertEqual(send()[-1]["aiStatus"],"busy")
            post.reset_mock()
            self.assertEqual(send(engine="local")[-1]["aiStatus"],"local")
            post.assert_not_called()

    def test_team_permissions(self):
        a,b=self.account("Owner"),self.account("Reader")
        workspace=self.call(a,"GET","/api/workspace")
        target=workspace["owner"]
        path="/api/datasets/"+str(workspace["active"])
        self.call(b,"GET",path+"/reviews",404)
        self.call(b,"GET","/api/workspace",404,headers={"X-Workspace":str(target)})
        self.call(a,"POST",path+"/chat",json={"question":"hello"})
        members=self.call(a,"POST","/api/members",json={"email":"reader@example.test","role":"Viewer"})
        self.call(b,"GET",path+"/reviews")
        shared=self.call(b,"GET","/api/workspace",headers={"X-Workspace":str(target)})
        self.assertEqual(shared["chats"],[])
        body={"subject":"Item","reason":"Check date"}
        self.call(b,"POST",path+"/cases",403,json=body,headers={"If-Match":"0"})
        self.call(b,"PATCH","/api/preferences",403,headers={"Origin":"http://other.invalid"},json={"dark":True})
        member="/api/members/"+str(members[-1]["id"])
        self.call(a,"PATCH",member,json={"role":"Analyst"})
        self.call(b,"POST",path+"/cases",201,json=body,headers={"If-Match":"0"})
        self.call(a,"DELETE",member)
        self.call(b,"GET",path+"/reviews",404)
        self.assertEqual(self.call(a,"GET","/api/workspace")["state"]["cases"][0]["owner"],"Unassigned")
