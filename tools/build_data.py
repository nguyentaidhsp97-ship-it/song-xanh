#!/usr/bin/env python3
"""Lay du lieu chung khoan VN (VNDirect, mien phi) va ghi data.json cho trang web.
Chay: python3 build_data.py [thu_muc_ra]
"""
import contextlib, io, json, re, sys, time, difflib, datetime as dt, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor

SECTORS = {
 "Ngân hàng": "VCB BID CTG TCB MBB VPB ACB HDB STB SHB VIB LPB TPB MSB EIB OCB SSB NAB KLB BVB ABB VAB",
 "Chứng khoán": "SSI VND VCI HCM VIX SHS MBS FTS CTS BSI VDS AGR ORS TCX VCK EVF DSE VPX",
 "Bất động sản": "VHM VIC VRE NVL KDH DXG NLG DIG PDR CEO HDG KHG TCH DXS HDC NTL SCR HQC LDG AGG IJC DPG HHS KOS SJS TAL VPI",
 "BĐS khu công nghiệp": "KBC IDC SZC BCM SIP GVR PHR VGC LHG D2D NTC TIP",
 "Xây dựng - Đầu tư công": "CII VCG HHV LCG C4G FCN CTD PC1 HBC KSB DHA VLB CTI TV2",
 "Thép - Vật liệu": "HPG HSG NKG TLH SMC VGS HT1 BMP NTP",
 "Dầu khí": "GAS PLX BSR PVD PVS PVT OIL PVC PVB CNG",
 "Bán lẻ - Tiêu dùng": "MWG PNJ FRT DGW MSN VNM SAB KDC DBC BAF QNS MCH PAN SBT VPL",
 "Công nghệ - Viễn thông": "FPT CMG CTR VGI ELC FOX",
 "Hóa chất - Phân bón": "DGC DPM DCM CSV BFC LAS DDV",
 "Cảng - Logistics": "GMD HAH VSC VOS PHP SGP VTP TMS",
 "Hàng không": "VJC HVN ACV AST SCS",
 "Điện - Năng lượng": "POW REE GEX GEE NT2 PC1 HDG GEG QTP PPC TV2 BCG BWE",
 "Thủy sản": "VHC ANV IDI FMC MPC ASM",
 "Dệt may": "TCM MSH TNG VGT GIL STK",
 "Bảo hiểm": "BVH BMI MIG PVI BIC",
 "Cao su - Săm lốp": "DPR DRC CSM TRC",
}
INDEXES = ["VNINDEX", "VN30", "HNX", "UPCOM"]
# Danh sach VN100 du phong (cap nhat tu VCI moi ngay)
VN100_FALLBACK = ("ACB ANV BAF BID BMP BSI BSR BVH BWE CII CMG CTD CTG CTR CTS DBC DCM DGW DIG DPM DSE DXG EIB EVF FPT FRT FTS GAS "
    "GEE GEX GMD GVR HAG HAH HCM HDB HDG HHV HPG HSG HT1 KBC KDC KDH KOS LPB MBB MCH MSB MSN MWG NAB NKG NLG NT2 NVL OCB PAN "
    "PC1 PDR PHR PLX PNJ POW PVD PVT REE SAB SBT SHB SIP SJS SSB SSI STB TAL TCB TCH TCX TPB VCB VCG VCI VCK VGC VHC VHM VIB "
    "VIC VIX VJC VND VNM VPB VPI VPL VPX VRE VSC VTP").split()
HDR = {"User-Agent": "Mozilla/5.0"}

def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HDR), timeout=25) as r:
                return json.loads(r.read().decode())
        except Exception as e:
            if i == tries - 1:
                print("loi", url, e, file=sys.stderr)
                return None
            time.sleep(1.5 * (i + 1))

def history(sym, days=420):
    to = int(time.time()) + 86400
    fr = to - days * 86400
    d = get(f"https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol={sym}&from={fr}&to={to}")
    if not d or d.get("s") != "ok" or not d.get("t"):
        return None
    ymd = [int(dt.datetime.fromtimestamp(t, dt.timezone(dt.timedelta(hours=7))).strftime("%Y%m%d")) for t in d["t"]]
    r2 = lambda xs: [round(float(x), 2) for x in xs]
    return {"t": ymd, "o": r2(d["o"]), "h": r2(d["h"]), "l": r2(d["l"]), "c": r2(d["c"]), "v": [int(x) for x in d["v"]]}

def post(url, body):
    try:
        req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={**HDR, "Content-Type": "application/json",
            "Referer": "https://trading.vietcap.com.vn/", "Origin": "https://trading.vietcap.com.vn"})
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode())
    except Exception as e:
        print("loi", url, e, file=sys.stderr)
        return None

def ymd_of(t):
    return int(dt.datetime.fromtimestamp(int(t), dt.timezone(dt.timedelta(hours=7))).strftime("%Y%m%d"))

def last_dnse(sym):
    to = int(time.time()) + 86400
    kind = "index" if sym in INDEXES else "stock"
    d = get(f"https://services.entrade.com.vn/chart-api/v2/ohlcs/{kind}?from={to - 15 * 86400}&to={to}&symbol={sym}&resolution=1D", tries=2)
    if not d or not d.get("t"):
        return None
    return ymd_of(d["t"][-1]), float(d["c"][-1])

def last_vci(sym):
    d = post("https://trading.vietcap.com.vn/api/chart/OHLCChart/gap-chart",
             {"timeFrame": "ONE_DAY", "symbols": [sym], "to": int(time.time()), "countBack": 3})
    if not d or not d[0].get("t"):
        return None
    c = float(d[0]["c"][-1])
    return ymd_of(d[0]["t"][-1]), c if sym in INDEXES else c / 1000

def dd(d):
    d = str(d)
    return f"{d[6:]}/{d[4:6]}/{d[:4]}"

def last_kbs(sym):
    if sym in INDEXES:
        return None
    to = dt.datetime.now(dt.timezone(dt.timedelta(hours=7)))
    fr = to - dt.timedelta(days=12)
    d = get(f"https://kbbuddywts.kbsec.com.vn/iis-server/investment/stocks/{sym}/data_day?sdate={fr:%d-%m-%Y}&edate={to:%d-%m-%Y}", tries=2)
    rows = (d or {}).get("data_day") or []
    if not rows:
        return None
    r = max(rows, key=lambda x: x["t"])
    return int(r["t"][:10].replace("-", "")), float(r["c"]) / 1000

CAFEF_OWN = {}
def last_cafef(sym):
    if sym in INDEXES:
        return None
    base = "https://cafef.vn/du-lieu/ajax/pagenew/datahistory/"
    d = get(f"{base}pricehistory.ashx?Symbol={sym}&StartDate=&EndDate=&PageIndex=1&PageSize=1", tries=2)
    f = get(f"{base}gdkhoingoai.ashx?Symbol={sym}&StartDate=&EndDate=&PageIndex=1&PageSize=1", tries=2)
    try:
        own = f["Data"]["Data"][0].get("DangSoHuu")
        if own is not None:
            CAFEF_OWN[sym] = round(float(own), 2)
    except Exception:
        pass
    try:
        r = d["Data"]["Data"][0]
        day, mon, yr = r["Ngay"].split("/")
        return int(yr + mon + day), float(r["GiaDongCua"])
    except Exception:
        return None

def vps_board(syms, day):
    out = {}
    st = [s for s in syms if s not in INDEXES]
    for i in range(0, len(st), 60):
        d = get("https://bgapidatafeed.vps.com.vn/getliststockdata/" + ",".join(st[i:i + 60]), tries=2)
        for r in d or []:
            try:
                c = float(r.get("lastPrice") or 0)
                if c > 0:
                    out[r["sym"]] = (day, c)
            except Exception:
                pass
    return out

def crosscheck(stocks):
    """Doi chieu gia dong cua cua VNDirect voi DNSE, VCI, KBS, CafeF va VPS (theo dung phien)."""
    syms = list(stocks)
    d0 = max(h["t"][-1] for h in stocks.values())
    per = {"DNSE": (last_dnse, 8), "VCI": (last_vci, 4), "KBS": (last_kbs, 6), "CafeF": (last_cafef, 4)}
    res = {}
    def run(item):
        name, (fn, k) = item
        with ThreadPoolExecutor(k) as ex:
            return name, dict(zip(syms, ex.map(fn, syms)))
    with ThreadPoolExecutor(4) as ex:
        for name, r in ex.map(run, per.items()):
            res[name] = r
    res["VPS"] = vps_board(syms, d0)
    expect = {n: sum(1 for s in syms if n in ("DNSE", "VCI") or s not in INDEXES) for n in res}
    src = {n: sum(1 for v in r.values() if v) for n, r in res.items()}
    bad = []
    for s in syms:
        h = stocks[s]
        by_day = dict(zip(h["t"], h["c"]))
        row = {"s": s, "d": h["t"][-1], "vnd": h["c"][-1]}
        notes = []
        for name, r in res.items():
            v = r.get(s)
            if not v:
                continue
            d, c = v
            row[name] = round(c, 2)
            ref = by_day.get(d)
            if ref is None:
                notes.append(f"{name} có phiên {dd(d)} mà VNDirect không có")
            elif abs(c - ref) > max(0.005 * ref, 0.011):
                notes.append(f"{name} lệch {round((c / ref - 1) * 100, 2)}% (phiên {dd(d)})")
        if notes:
            row["note"] = "; ".join(notes)
            bad.append(row)
    return {"sources": src, "expected": expect, "checked": len(syms), "mismatch": bad}

def fundamentals(syms):
    out = {}
    codes = [s for s in syms if s not in INDEXES]
    key = {"MARKETCAP": "mc", "PRICE_TO_EARNINGS": "pe", "PRICE_TO_BOOK": "pb", "ROAE_TR_AVG5Q": "roe", "DIVIDEND_YIELD": "dy"}
    for i in range(0, len(codes), 40):
        q = urllib.parse.urlencode({"order": "reportDate", "where": "code:" + ",".join(codes[i:i + 40]),
                                    "filter": "ratioCode:" + ",".join(key), "size": 1000})
        for r in (get("https://api-finfo.vndirect.com.vn/v4/ratios/latest?" + q) or {}).get("data") or []:
            v = r.get("value")
            if v is None or r.get("ratioCode") not in key:
                continue
            k = key[r["ratioCode"]]
            v = v / 1e12 if k == "mc" else v * 100 if k in ("roe", "dy") else v
            out.setdefault(r["code"], {})[k] = round(v, 2)
    for s, own in CAFEF_OWN.items():
        out.setdefault(s, {})["nn"] = own
    return out

def vn100():
    try:
        req = urllib.request.Request("https://trading.vietcap.com.vn/api/price/symbols/getByGroup?group=VN100",
            headers={**HDR, "Referer": "https://trading.vietcap.com.vn/", "Origin": "https://trading.vietcap.com.vn", "Accept-Encoding": "identity"})
        with urllib.request.urlopen(req, timeout=25) as r:
            raw = r.read()
        if raw[:2] == b"\x1f\x8b":
            import gzip
            raw = gzip.decompress(raw)
        codes = [x["symbol"] for x in json.loads(raw.decode())]
        if len(codes) >= 90:
            return codes, "VCI"
    except Exception as e:
        print("loi VN100", e, file=sys.stderr)
    return VN100_FALLBACK, "du phong"

def finfo(path, q, sort, size, fields):
    u = f"https://api-finfo.vndirect.com.vn/v4/{path}?" + urllib.parse.urlencode({"q": q, "sort": sort, "size": size, "fields": fields})
    d = get(u)
    return (d or {}).get("data") or []

VN_TZ = dt.timezone(dt.timedelta(hours=7))
NEWS_DAYS, NEWS_MAX, EVENT_DAYS = 45, 8, 45

def news_kind(t):
    t = t.lower()
    for k, pat in (("GD nội bộ", r"người nội bộ|người có liên quan|cổ đông lớn|đăng ký (mua|bán)|giao dịch cổ phiếu|(chưa|đã) (mua|bán)"),
                   ("Cổ tức", r"cổ tức|cổ phiếu thưởng"),
                   ("KQKD", r"lợi nhuận|doanh thu|báo cáo tài chính|bctc|kết quả kinh doanh|kqkd|lãi (trước|sau|ròng|quý|kỷ lục)|(báo|thua) lỗ"),
                   ("Phát hành", r"phát hành|chào bán|quyền mua|tăng vốn|niêm yết bổ sung"),
                   ("Nhân sự", r"nhân sự|bổ nhiệm|miễn nhiệm|từ nhiệm"),
                   ("Nghị quyết", r"nghị quyết|đhđcđ|đại hội")):
        if re.search(pat, t):
            return k
    return ""

def news_cafef(sym):
    """None = loi nguon, [] = khong co tin."""
    d = get(f"https://cafef.vn/du-lieu/Ajax/PageNew/News.ashx?Symbol={sym}&PageIndex=1&PageSize=10&NewsType=0", tries=2)
    if d is None:
        return None
    out = []
    for r in d.get("Data") or []:
        try:
            when = dt.datetime.fromtimestamp(int(re.search(r"\d+", r["DeployDate"]).group()) / 1000, VN_TZ)
            link = r["LinkDetail"].split("?")[0]
            out.append([int(when.strftime("%Y%m%d%H%M")), " ".join(r["Title"].split()), link if link.startswith("http") else "https://cafef.vn" + link, "CafeF"])
        except Exception:
            pass
    return out

def news_vnd(codes):
    """Cong bo thong tin tu HOSE/HNX/UPCoM va tin doanh nghiep, qua VNDirect."""
    out, ok, known = {}, False, set(codes)
    since = (dt.datetime.now(VN_TZ) - dt.timedelta(days=NEWS_DAYS)).strftime("%Y-%m-%d")
    for i in range(0, len(codes), 30):
        q = urllib.parse.urlencode({"q": f"tagCodes:{','.join(codes[i:i + 30])}~newsDate:gte:{since}~locale:VN", "sort": "newsDate:desc", "size": 1000,
                                    "fields": "newsGroup,newsType,tagCodes,newsTitle,newsDate,newsTime,newsSource,newsUrl,dstockUrl"})
        d = get("https://api-finfo.vndirect.com.vn/v4/news?" + q)
        ok = ok or d is not None
        for r in (d or {}).get("data") or []:
            tags = [c for c in (r.get("tagCodes") or "").split(",") if c]
            if r.get("newsGroup") not in ("disclosure", "rights_disclosure", "company_news") or r.get("newsType") in ("etf", "bond") or len(tags) > 3:
                continue
            src = {"TAPCHICONGTHUONG": "TC Công Thương", "UPCOM": "UPCoM"}.get(r.get("newsSource"), r.get("newsSource") or "VNDirect")
            when = int(r["newsDate"].replace("-", "") + (r.get("newsTime") or "00:00").replace(":", "")[:4])
            for c in tags:
                if c in known and c in codes[i:i + 30]:
                    out.setdefault(c, []).append([when, " ".join(r["newsTitle"].split()), r.get("newsUrl") or r.get("dstockUrl") or "", src])
    return out if ok else None

def company_news(codes):
    """{ma: [[yyyymmddHHMM, tieu de, link, nguon, loai], ...]} moi nhat truoc, da bo tin trung."""
    with ThreadPoolExecutor(4) as ex:
        cf = dict(zip(codes, ex.map(news_cafef, codes)))
    vnd = news_vnd(codes)
    since = int((dt.datetime.now(VN_TZ) - dt.timedelta(days=NEWS_DAYS)).strftime("%Y%m%d0000"))
    stat = {"CafeF": sum(v is not None for v in cf.values()), "VNDirect": len(codes) if vnd is not None else 0}
    out = {}
    for c in codes:
        seen, rows = [], []
        for r in sorted((cf[c] or []) + (vnd or {}).get(c, []), key=lambda r: -r[0]):
            if r[0] < since or not r[1] or not r[2].startswith("https://"):
                continue
            title = re.sub(rf"^{c}\s*[:-]\s*", "", r[1])
            key = re.sub(r"\W+", " ", title.lower()).strip()
            # so khac nhau (vd nghi quyet 157 va 158) thi khong coi la trung
            if any(key == k or (re.findall(r"\d+", key) == re.findall(r"\d+", k) and difflib.SequenceMatcher(None, key, k).ratio() > .85) for k in seen):
                continue
            seen.append(key)
            rows.append([r[0], title[:1].upper() + title[1:], r[2], r[3], news_kind(title)])
            if len(rows) == NEWS_MAX:
                break
        if rows:
            out[c] = rows
    return out, stat

def company_events(codes):
    """Su kien quyen sap toi: ngay GDKHQ, hop DHCD, co phieu bo sung bat dau giao dich. None = loi nguon."""
    now = dt.datetime.now(VN_TZ)
    out, seen, known = [], set(), set(codes)
    d = get("https://api-finfo.vndirect.com.vn/v4/events?" + urllib.parse.urlencode({
        "q": f"effectiveDate:gte:{now:%Y-%m-%d}~effectiveDate:lte:{now + dt.timedelta(days=EVENT_DAYS):%Y-%m-%d}~locale:VN", "sort": "effectiveDate:asc", "size": 1000}))
    if d is None:
        return None
    for r in d.get("data") or []:
        k = (r.get("code"), r.get("type"), r.get("effectiveDate"), r.get("note"))
        if r.get("code") not in known or k in seen:
            continue
        seen.add(k)
        e = {"s": r["code"], "d": int(r["effectiveDate"].replace("-", "")), "k": r.get("type"), "t": r.get("typeDesc") or "", "n": r.get("note") or ""}
        if r.get("type") == "DIVIDEND" and r.get("actualDate"):
            e["pay"] = int(r["actualDate"].replace("-", ""))
        same = next((x for x in out if e["k"] == "LISTED" and (x["s"], x["d"], x["k"]) == (e["s"], e["d"], e["k"])), None)
        if e["k"] == "LISTED":  # gop cac dot co phieu bo sung cung ngay
            e["q"] = int(r.get("numberOfShares") or 0)
            if same:
                same["q"] += e["q"]
                e = same
            if e["q"]:
                e["n"] = f"{e['q']:,} cổ phiếu".replace(",", ".")
        if not same:
            out.append(e)
    return out

def add_news(data, out):
    codes = [s for s in data["stocks"] if s not in INDEXES]
    news, stat, ev = {}, {"CafeF": 0, "VNDirect": 0}, None
    try:
        news, stat = company_news(codes)
        ev = company_events(codes)
    except Exception as e:
        print("loi tin tuc", e, file=sys.stderr)
    old = {}
    if not news or ev is None:  # nguon loi: giu tin cua lan truoc
        try:
            with open(f"{out}/data.json", encoding="utf-8") as f:
                old = json.load(f)
        except Exception:
            pass
    data["news"] = news or old.get("news", {})
    data["events"] = ev if ev is not None else old.get("events", [])
    print("tin tuc:", sum(map(len, data["news"].values())), "tin,", len(data["news"]), "ma;", len(data["events"]), "su kien; nguon",
          ", ".join(f"{k} {v}/{len(codes)}" for k, v in stat.items()))
    for k, v in {**stat, "su kien VNDirect": 0 if ev is None else len(codes)}.items():
        if v < 0.5 * len(codes):
            print("CANH BAO: nguon tin", k, "khong tra du lieu (co the bi chan)")

def main(out):
    sector_of = {}
    for g, s in SECTORS.items():
        for c in s.split():
            sector_of.setdefault(c, g)
    v100, v100src = vn100()
    for c in v100:
        sector_of.setdefault(c, "Khác")
    syms = INDEXES + list(sector_of)
    with ThreadPoolExecutor(8) as ex:
        hs = dict(zip(syms, ex.map(history, syms)))
    stocks = {}
    for s, h in hs.items():
        if not h or len(h["t"]) < 60:
            continue
        h["g"] = sector_of.get(s, "Chỉ số")
        stocks[s] = h
    last = max(h["t"][-1] for h in stocks.values())
    day = f"{str(last)[:4]}-{str(last)[4:6]}-{str(last)[6:]}"
    px = finfo("stock_prices", f"date:{day}~type:STOCK", "nmValue:desc", 500,
               "code,floor,close,pctChange,nmValue,nmVolume,basicPrice")
    fo = finfo("foreigns", f"tradingDate:{day}~type:STOCK", "netVal:desc", 2000, "code,floor,netVal,buyVal,sellVal")
    info = {p["code"]: p for p in px}
    def row(p):
        return {"s": p["code"], "x": p.get("floor"), "c": p.get("close"), "p": round(p.get("pctChange") or 0, 2),
                "val": round((p.get("nmValue") or 0) / 1e9, 1)}
    top_val = [row(p) for p in px if p.get("floor") == "HOSE"][:20]
    def frow(f):
        p = info.get(f["code"], {})
        return {"s": f["code"], "net": round(f["netVal"] / 1e9, 1), "c": p.get("close"), "p": round(p.get("pctChange") or 0, 2)}
    fo = [f for f in fo if f.get("netVal") is not None]
    buy = [frow(f) for f in fo if f["netVal"] > 0][:20]
    sell = [frow(f) for f in sorted(fo, key=lambda f: f["netVal"]) if f["netVal"] < 0][:20]
    fsum = round(sum(f["netVal"] for f in fo if f.get("floor") == "HOSE") / 1e9, 1)
    today = {p["code"]: [round(p.get("pctChange") or 0, 2), round((p.get("nmValue") or 0) / 1e9, 1)] for p in px}
    check = crosscheck(stocks)
    fund = fundamentals(list(stocks))
    data = {"vn100": [c for c in v100 if c in stocks], "check": check, "fund": fund, "date": day, "built": dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).strftime("%H:%M %d/%m/%Y"),
            "sectors": list(SECTORS) + (["Khác"] if any(h["g"] == "Khác" for h in stocks.values()) else []), "stocks": stocks, "today": today,
            "topValue": top_val, "foreignBuy": buy, "foreignSell": sell, "foreignNetHOSE": fsum}
    news_log = io.StringIO()
    with contextlib.redirect_stdout(news_log):
        add_news(data, out)
    with open(f"{out}/data.json", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print("ok", day, len(stocks), "ma", len(top_val), len(buy), len(sell))
    print("VN100:", len(data["vn100"]), "ma, nguon", v100src)
    c = data["check"]
    print("doi chieu:", ", ".join(f"{k} {v}/{c['expected'][k]}" for k, v in c["sources"].items()), ";", len(c["mismatch"]), "ma lech;", "co ban:", len(data["fund"]), "ma")
    for r in c["mismatch"]:
        print("  lech", r["s"], "VND", r["vnd"], "DNSE", r.get("dnse"), "VCI", r.get("vci"), "-", r["note"])
    for k, v in c["sources"].items():
        if v < 0.5 * c["expected"][k]:
            print("CANH BAO: nguon", k, "khong tra du lieu (co the bi chan)")
    print(news_log.getvalue(), end="")

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
