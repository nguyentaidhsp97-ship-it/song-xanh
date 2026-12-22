#!/usr/bin/env python3
"""Chan du lieu hong truoc khi dang. Chay: python3 check_data.py data.json"""
import json, sys

d = json.load(open(sys.argv[1], encoding="utf-8"))
err = []
if len(d["stocks"]) < 150:
    err.append(f"chi co {len(d['stocks'])} ma")
if "VNINDEX" not in d["stocks"]:
    err.append("thieu VNINDEX")
if not d.get("fund"):
    err.append("thieu chi so co ban")
if err:
    sys.exit("Du lieu khong dat: " + "; ".join(err))
print("Du lieu dat:", d["date"], len(d["stocks"]), "ma, dung luc", d["built"])
