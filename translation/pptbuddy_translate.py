"""PPTBuddy অফলাইন অনুবাদক: PDF (ইংরেজি) -> PDF (বাংলা), লেআউট ঠিক রেখে।
pip install pymupdf ctranslate2 sentencepiece sacremoses huggingface_hub
চালান:  python pptbuddy_translate.py            (ফাইল বাছার উইন্ডো আসবে)
        python pptbuddy_translate.py file.pdf [--test]
"""
import csv, html, json, os, re, sys, urllib.request
for _s in (sys.stdout, sys.stderr):      # Windows কনসোলে বাংলা লিখতে গিয়ে ক্র্যাশ ঠেকাতে
    try: _s.reconfigure(encoding="utf-8", errors="replace")
    except Exception: pass
from pathlib import Path
import pymupdf as fz

HOME = Path.home() / ".pptbuddy"
MODEL = "manasdutta04/indictrans2-en-indic-dist-200M-ct2"   # MIT
FONT_URL = "https://raw.githubusercontent.com/google/fonts/main/ofl/hindsiliguri/HindSiliguri-%s.ttf"  # OFL
CREDITS = """
PPTBuddy translator - ব্যবহৃত ওপেন-সোর্স অংশ ও কৃতিত্ব
- অনুবাদ মডেল: IndicTrans2 (AI4Bharat, IIT Madras), MIT লাইসেন্স।
  Gala et al., "IndicTrans2: Towards High-Quality and Accessible Machine Translation Models
  for all 22 Scheduled Indian Languages", TMLR 2023.
  CTranslate2 int8 রূপান্তর: manasdutta04/indictrans2-en-indic-dist-200M-ct2 (Hugging Face), MIT।
- ইঞ্জিন: CTranslate2 (OpenNMT), SentencePiece (Google), sacremoses, huggingface_hub।
- PDF: PyMuPDF (Artifex Software), AGPL-3.0 / কমার্শিয়াল দ্বৈত লাইসেন্স।
- বাংলা ফন্ট: Hind Siliguri (Indian Type Foundry), SIL Open Font License 1.1।
- Glossary: নিচের DEFAULT_GLOSSARY এর শব্দগুলো PPTBuddy প্রকল্পের জন্য নিজে লেখা (কোনো তৃতীয় পক্ষের
  তালিকা থেকে কপি করা নয়)। বাইরের glossary যোগ করলে তার লাইসেন্স ও কৃতিত্ব এখানে লিখুন।
"""
DEFAULT_GLOSSARY = """computer network,কম্পিউটার নেটওয়ার্ক
data communication,ডেটা কমিউনিকেশন
protocol,প্রোটোকল
server,সার্ভার
client,ক্লায়েন্ট
router,রাউটার
switch,সুইচ
hub,হাব
bridge,ব্রিজ
modem,মডেম
gateway,গেটওয়ে
repeater,রিপিটার
topology,টপোলজি
bus topology,বাস টপোলজি
star topology,স্টার টপোলজি
ring topology,রিং টপোলজি
mesh topology,মেশ টপোলজি
tree topology,ট্রি টপোলজি
hybrid topology,হাইব্রিড টপোলজি
transmission medium,ট্রান্সমিশন মাধ্যম
sender,প্রেরক
receiver,প্রাপক
message,মেসেজ
internet,ইন্টারনেট
intranet,ইন্ট্রানেট
extranet,এক্সট্রানেট
bandwidth,ব্যান্ডউইথ
firewall,ফায়ারওয়াল
database,ডেটাবেস
operating system,অপারেটিং সিস্টেম
software,সফটওয়্যার
hardware,হার্ডওয়্যার
algorithm,অ্যালগরিদম
data structure,ডেটা স্ট্রাকচার
memory,মেমোরি
processor,প্রসেসর
cpu,সিপিইউ
input device,ইনপুট ডিভাইস
output device,আউটপুট ডিভাইস
binary,বাইনারি
network,নেটওয়ার্ক
packet,প্যাকেট
ip address,আইপি অ্যাড্রেস
wireless,ওয়্যারলেস
fiber optic,ফাইবার অপটিক
coaxial cable,কোঅ্যাক্সিয়াল ক্যাবল
twisted pair,টুইস্টেড পেয়ার
simplex,সিমপ্লেক্স
half-duplex,হাফ-ডুপ্লেক্স
full-duplex,ফুল-ডুপ্লেক্স
"""
BULLET = re.compile(r"^\s*([•●▪■◦‣❖➢⮚✓–\-]|\d{1,2}[.)])\s*")

def fonts():
    d = HOME / "fonts"; d.mkdir(parents=True, exist_ok=True)
    for w in ("Regular", "Bold"):
        f = d / f"HindSiliguri-{w}.ttf"
        if not f.exists():
            tmp = f.with_suffix(".part")
            urllib.request.urlretrieve(FONT_URL % w, tmp); tmp.replace(f)
    return d

def skip(t):
    """সংখ্যা, লিংক, ইমেইল, সূত্র, বাইনারি: অনুবাদ হবে না"""
    s = t.strip()
    if len(re.findall(r"[A-Za-z]{2,}", s)) == 0: return True
    if re.match(r"^(https?://|www\.)\S+$|^\S+@\S+$", s): return True
    words = re.findall(r"[A-Za-z]{3,}", s)
    return bool(re.search(r"[=∑∫√≤≥⊕∧∨¬→^]", s)) and len(words) < 4

def bengali(s):
    # মডেল দেবনাগরীতে লেখে; বাংলা লিপিতে রূপান্তর
    out = "".join(chr(ord(c) + 0x80) if 0x900 <= ord(c) <= 0x97F and c not in "।॥" else c for c in s)
    out = out.replace("\u09b5", "ব").replace("\u09b3", "ল")
    return re.sub(r"\s+([,।?!:;)])", r"\1", out).replace("( ", "(")

class Translator:
    def __init__(self, glossary="glossary.csv", test=False):
        self.test, self.cache = test, {}
        self.gloss = {}
        p = Path(glossary)
        src = p.open(encoding="utf-8-sig") if p.is_file() else DEFAULT_GLOSSARY.splitlines()
        self.gloss = {r[0].strip().lower(): r[1].strip() for r in csv.reader(src) if len(r) > 1}
        self.rx = None
        if self.gloss:
            keys = sorted(self.gloss, key=len, reverse=True)
            self.rx = re.compile(r"\b(" + "|".join(map(re.escape, keys)) + r")\b", re.I)
        if test: return
        print("Loading model... first run downloads ~211 MB, please wait (progress bar below)", flush=True)
        import ctranslate2, sentencepiece as spm
        from huggingface_hub import snapshot_download
        from sacremoses import MosesTokenizer
        path = snapshot_download(MODEL, local_dir=str(HOME / "model"))
        self.model = ctranslate2.Translator(path, device="cpu", compute_type="int8",
                                            intra_threads=max(1, (os.cpu_count() or 2) - 1))
        self.src = spm.SentencePieceProcessor(model_file=f"{path}/model.SRC")
        self.tgt = spm.SentencePieceProcessor(model_file=f"{path}/model.TGT")
        self.tok = MosesTokenizer(lang="en")

    def _mt(self, sents, beam=2):
        """সব বাক্য এক ব্যাচে: ছোট-বড় সাজিয়ে, টোকেন হিসেবে ব্যাচ করে (এটাই সবচেয়ে বড় গতি-বাড়ানো)"""
        order = sorted(range(len(sents)), key=lambda i: len(sents[i]))
        batch = [["eng_Latn", "ben_Beng", *self.src.encode(
            self.tok.tokenize(sents[i], return_str=True, escape=False), out_type=str)][:200] for i in order]
        res = self.model.translate_batch(batch, beam_size=beam, max_batch_size=1500, batch_type="tokens",
                                         max_decoding_length=200, repetition_penalty=1.05)
        out = [""] * len(sents)
        for i, r in zip(order, res): out[i] = bengali(self.tgt.decode(r.hypotheses[0]))
        return out

    def prepare(self, texts, beam=2, progress=print):
        """সব টেক্সট একসাথে অনুবাদ করে cache এ রাখে; পরে __call__ শুধু cache থেকে পড়ে"""
        units = {}
        for t in texts:
            if skip(t): continue
            for u in re.split(r"(?<=[.?!])\s+(?=[A-Z])", t):
                if u not in self.cache and not self.gloss.get(u.strip().rstrip(":.").lower()): units[u] = None
        todo = list(units)
        if self.test or not todo: return
        masked, terms = [], []
        for u in todo:
            tl = []
            def hold(m, tl=tl): tl.append(self.gloss[m[0].lower()]); return f"<ID{len(tl)}>"
            masked.append(self.rx.sub(hold, u) if self.rx else u); terms.append(tl)
        progress(f"অনুবাদ চলছে: {len(todo)}টি বাক্য")
        outs = self._mt(masked, beam)
        redo = []
        for k, (u, o, tl) in enumerate(zip(todo, outs, terms)):
            for i, t in enumerate(tl, 1):
                o, n = re.subn(rf"<\s*(ID|আইডি)\s*[{i}{'০১২৩৪৫৬৭৮৯'[i % 10]}]\s*>", t, o, count=1, flags=re.I)
                if not n: redo.append(k); break
            self.cache[u] = o
        if redo:                                   # ট্যাগ হারালে গ্লোসারি ছাড়া আবার (একবারে)
            for k, o in zip(redo, self._mt([todo[k] for k in redo], beam)): self.cache[todo[k]] = o

    def sentence(self, s):
        exact = self.gloss.get(s.strip().rstrip(":.").lower())
        if exact: return exact + (":" if s.rstrip().endswith(":") else "")
        if s in self.cache: return self.cache[s]
        if self.test:
            return "এটি লেআউট পরীক্ষার নমুনা বাংলা লেখা " * max(1, len(s) // 45)
        self.prepare([s]); return self.cache[s]

    def __call__(self, text):
        if skip(text): return text
        parts = re.split(r"(?<=[.?!])\s+(?=[A-Z])", text)
        return " ".join(self.sentence(x) for x in parts)

def paragraphs(page):
    """(rect, text, bullet, size, color, bold) তালিকা; টেবিল হলে সেল ধরে ধরে"""
    data = page.get_text("dict", flags=fz.TEXTFLAGS_TEXT)["blocks"]
    lines = [l for b in data for l in b.get("lines", []) if "".join(s["text"] for s in l["spans"]).strip()]
    cells = []
    if len(page.get_drawings()) >= 12:          # find_tables ধীর; শুধু দাগ/বক্স থাকলেই
        cells = [fz.Rect(c) for t in page.find_tables().tables for c in t.cells if c]
    def cell_of(r):
        mid = (r.tl + r.br) / 2
        return next((i for i, c in enumerate(cells) if mid in c), None)
    rows = []                      # justify করা লাইনের টুকরোগুলো আগে জোড়া
    for l in sorted(lines, key=lambda l: (round(l["bbox"][3] / 4), l["bbox"][0])):
        r = fz.Rect(l["bbox"]); s = max(l["spans"], key=lambda s: len(s["text"]))
        text = "".join(x["text"] for x in l["spans"]).strip()
        p = rows[-1] if rows else None
        if (p and abs(p["r"].y1 - r.y1) < s["size"] * .4 and -2 < r.x0 - p["r"].x1 < s["size"] * 4
                and cell_of(p["r"]) == cell_of(r)):
            p["r"] |= r; p["text"] += " " + text
        else:
            rows.append(dict(r=r, s=s, text=text))
    groups, last = [], None
    for row in rows:
        r, s, text = row["r"], row["s"], row["text"]
        cell = cell_of(r)
        g = groups[-1] if groups else None
        same = g and g["cell"] == cell and (cell is not None or (
            not BULLET.match(text) and abs(s["size"] - g["size"]) < 1.5
            and -s["size"] * .5 < r.y0 - last.y1 < s["size"] * .6
            and r.x0 < g["rect"].x1 and r.x1 > g["rect"].x0))
        if same:
            g["rect"] |= r; g["text"] += " " + text
        else:
            groups.append(dict(rect=r, text=text, size=s["size"], cell=cell,
                               color="#%06x" % s["color"], bold=bool(s["flags"] & 16)))
        last = r
    for g in groups:
        g["bullet"] = ""
        m = BULLET.match(g["text"])
        if m: g["bullet"], g["text"] = m[1], g["text"][m.end():]
        g["cellrect"] = cells[g["cell"]] if g["cell"] is not None else None
    return groups

def room(page, g, groups):
    """ছবি বা অন্য লেখার ওপর না গিয়ে বাক্স কতটা বাড়ানো যায়"""
    if g["cellrect"]: return g["cellrect"] + (2, 1, -2, -1)
    r = fz.Rect(g["rect"]); pr = page.rect
    obstacles = [o["rect"] for o in groups if o is not g]
    if r.x1 > pr.width * .9 and r.y1 < pr.height * .22 and r.x0 > pr.width * .3:
        return fz.Rect(min(r.x0, pr.width * .25), r.y0 - 1, r.x1, r.y1 + 6)   # ডানে সাজানো শিরোনাম
    obstacles += [fz.Rect(i["bbox"]) for i in page.get_image_info()
                  if fz.Rect(i["bbox"]).get_area() < pr.get_area() * .5]
    right, bottom = pr.x1 - r.x0 * .5 if r.x0 < pr.width / 2 else r.x1, pr.y1 - 8
    for o in obstacles:
        if o.y0 < r.y1 and o.y1 > r.y0 and o.x0 >= r.x1 - 2: right = min(right, o.x0 - 4)
    for o in obstacles:
        if o.x0 < right and o.x1 > r.x0 and o.y0 >= r.y1 - 2: bottom = min(bottom, o.y0 - 1)
    return fz.Rect(r.x0, r.y0 - 1, max(right, r.x1), max(bottom, r.y1 + 2))

def translate_pdf(src, out=None, progress=print, test=False, min_scale=.55, beam=2):
    src = Path(src)
    out = Path(out) if out else src.with_name(f"PPTBUDDY_{src.stem}.pdf")
    fdir = fonts(); arch = fz.Archive(str(fdir))
    css = ("@font-face{font-family:h;src:url(HindSiliguri-Regular.ttf);}"
           "@font-face{font-family:h;src:url(HindSiliguri-Bold.ttf);font-weight:bold;}"
           "*{font-family:h;margin:0;padding:0;line-height:1.0;}")
    g = src.with_name("glossary.csv")
    tr = Translator(g if g.exists() else "", test)
    original, result = fz.open(src), fz.open()
    progress("লেখা পড়া হচ্ছে...")
    tr.beam = beam
    tr.prepare([g["text"] for n in range(len(original)) for g in paragraphs(original[n])], progress=progress, beam=beam)
    page_map = []                       # মূল পৃষ্ঠা -> অনূদিত পৃষ্ঠাগুলো (side-by-side এর জন্য)
    for n in range(len(original)):
        result.insert_pdf(original, from_page=n, to_page=n)
        page = result[-1]; used = [len(result)]; rest = []
        try:
            groups = [g for g in paragraphs(page)]
            jobs = []
            for g in groups:
                new = tr(g["text"])
                if new != g["text"]: jobs.append((g, new, room(page, g, groups)))
            for g, _, _ in jobs:
                page.add_redact_annot(g["rect"], fill=False)
            page.apply_redactions(images=fz.PDF_REDACT_IMAGE_NONE, graphics=fz.PDF_REDACT_LINE_ART_NONE)
            for g, new, box in jobs:
                body = html.escape((g["bullet"] + "  " if g["bullet"] else "") + new)
                top = g["rect"].x1 > page.rect.width * .9 and g["rect"].y1 < page.rect.height * .22
                align = "right" if top and g["rect"].x0 > page.rect.width * .3 else "left"
                if g["bold"]: body = f"<b>{body}</b>"
                snippet = f'<p style="font-size:{g["size"]*.92}px;color:{g["color"]};text-align:{align}">{body}</p>'
                spare, _ = page.insert_htmlbox(box, snippet, css=css, archive=arch, scale_low=min_scale)
                if spare < 0: rest.append(snippet)          # জায়গা হয়নি: পরের পৃষ্ঠায়
            while rest:
                extra = result.new_page(width=page.rect.width, height=page.rect.height)
                used.append(len(result))
                story = "".join(rest); rest = []
                extra.insert_htmlbox(extra.rect + (36, 30, -36, -30), story, css=css, archive=arch)
                page = result[used[0] - 1]
        except Exception as e:           # সমস্যা হলেও পৃষ্ঠার ক্রম ঠিক থাকবে
            progress(f"পৃষ্ঠা {n+1} বাদ গেল: {e}")
        page_map.append(used)
        progress(f"{n+1}/{len(original)}")
        if (n + 1) % 30 == 0 and n + 1 < len(original):   # মাঝপথে থামলেও PDF থাকবে (ধীর, তাই কম)
            result.save(out, garbage=0, deflate=False)
    result.subset_fonts()
    result.save(out, garbage=3, deflate=True)
    out.with_suffix(".map.json").write_text(json.dumps(page_map))
    return out, page_map

if __name__ == "__main__":
    if "--credits" in sys.argv: print(CREDITS); sys.exit()
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        print("Opening file chooser (check the taskbar if you do not see it)...", flush=True)
        try:
            from tkinter import Tk, filedialog
            root = Tk(); root.withdraw(); root.attributes("-topmost", True); root.update()
            f = filedialog.askopenfilename(parent=root, title="Choose a PDF", filetypes=[("PDF", "*.pdf")])
            root.destroy()
        except Exception as e:
            print("File window not available:", e)
            f = input("Type or drag the PDF path here, then press Enter: ").strip().strip('"')
        if not f: sys.exit("No file chosen.")
        args = [f]
    print("Starting:", args[0], flush=True)
    print("Done:", translate_pdf(args[0], test="--test" in sys.argv, beam=1 if "--fast" in sys.argv else 2)[0])
