#!/usr/bin/env python3
"""Provision N legitimate FinPay test users and seed their wallets for k6 benchmarks."""
import json, sys, urllib.request, uuid

BASE = "http://localhost:8083"
N = int(sys.argv[1]) if len(sys.argv) > 1 else 20

def req(method, path, body=None, headers=None):
    h = {"Content-Type": "application/json"}
    if headers:
        h.update(headers)
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, headers=h, method=method)
    with urllib.request.urlopen(r, timeout=15) as resp:
        return resp.status, json.loads(resp.read().decode())

users = []
run_id = uuid.uuid4().hex[:6]
for i in range(N):
    email = f"bench.{run_id}.{i}@finpay.test"
    reg_headers = {"X-Forwarded-For": f"10.0.1.{i}"}
    _, reg = req("POST", "/api/auth/register", {
        "fullName": f"Bench User {i}",
        "email": email,
        "password": "Password123!"
    }, reg_headers)
    uid = reg["userId"]
    token = reg["token"]
    auth = {"Authorization": f"Bearer {token}"}
    # Seed 100,000 INR via payment charge
    req("POST", "/api/payments/charge", {
        "amount": 100000.00,
        "currency": "INR",
        "paymentMethod": "UPI"
    }, {**auth, "Idempotency-Key": f"seed-{run_id}-{i}"})
    users.append({"userId": uid, "token": token, "email": email})

with open("benchmarks/users.json", "w") as f:
    json.dump(users, f, indent=2)
print(f"Seeded {len(users)} users into benchmarks/users.json (run_id={run_id})")
