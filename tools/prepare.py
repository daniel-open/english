"""Rebuild one or both web lessons from their standalone HTML files."""
import argparse
import base64
from hashlib import sha256
import json
from pathlib import Path
import re
import mmap

if __package__:
    from .offline import package
else:
    from offline import package

DOCS = Path(__file__).resolve().parents[1] / "docs"
HOME = '''<div class="course-brand">
<a class="course-back" href="../" aria-label="返回学习首页" title="返回学习首页">
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/></svg>
</a>'''
STYLE = """
.course-brand{display:flex;align-items:center;gap:14px;justify-self:start}
.course-back{display:grid;place-items:center;min-height:38px;min-width:36px;color:#625b7c;border-radius:10px}
.course-back:hover,.course-back:focus-visible{color:#5940c8;background:#efeaff}
@media(max-width:980px){.course-brand{gap:7px}.course-back{min-width:31px}}
@media(max-width:385px){.course-brand{gap:4px}.course-brand button.logo>svg,.course-brand button.brand>svg{display:none}}
"""


def read_var(text, name):
    start = text.index("const " + name + "=") + len(name) + 7
    value, end = json.JSONDecoder().raw_decode(text, start)
    assert text[end] == ";", name
    return value, start, end


def once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f"Unexpected source format near {old[:64]}")
    return text.replace(old, new, 1)


def connect(text, kind):
    """Attach the same login and storage adapter to both generated lessons."""
    def replace(old, new):
        nonlocal text
        text = once(text, old, new)

    if '<body>' in text:
        replace('<body>', f'<body data-course="{kind}">')
    replace('</head>', '<meta name="referrer" content="no-referrer">\n<link rel="stylesheet" href="../sync.css"></head>')
    replace('<script>', '<script src="../study.js"></script>\n<script>')
    replace("document.addEventListener('keydown',e=>{", """document.addEventListener('keydown',e=>{
 if(e.target.closest?.('[data-sync],.sync-dialog')||document.querySelector('.sync-dialog[open]'))return;""")
    if kind == "kk":
        replace('<button class="headBtn" data-do="guide">',
                '<div class="account-tools"><button class="headBtn" data-do="guide">')
        replace('学习指南</button>', '学习指南</button><div data-sync></div></div>')
        replace("const STORE='kk.private.lai.1';\n", "")
        replace("JSON.parse(localStorage.getItem(STORE)||'{}')", "Study.read('kk')")
        replace("localStorage.setItem(STORE,JSON.stringify({speed,last:current.id,known:[...known],saved:[...saved],missed:[...missed]}))",
                "Study.save('kk',{speed,last:current.id,known:[...known],saved:[...saved],missed:[...missed]})")
        replace("收藏和学习进度保存在当前浏览器里。", "未登录时保存在本机，登录后可跨设备同步。")
        replace("收藏、掌握情况和错题依赖当前浏览器的本地存储，换浏览器或设备后不会自动同步。",
                "点击右上角的 GitHub 图标登录，即可在手机和电脑之间同步收藏、已掌握音标和错题。")
        replace("\nshow('home');\n", """
show('home');
Study.listen('kk',p=>{
 if(!p)return;
 speed=p.speed;
 current=by(p.last)||current;
 for(const [set,items] of [[known,p.known],[saved,p.saved],[missed,p.missed]]){
  set.clear();
  for(const id of items||[])set.add(id)
 }
 if(view==='home'){
  const opened=$('#deck').classList.contains('open'),offset=$('#deck').scrollTop;
  drawHome();
  if(opened){$('#deck').classList.add('open');$('#deck').scrollTop=offset}
 }else if(view==='library')drawLibrary()
});
""")
    else:
        replace('<i data-i="tune"></i></button>',
                '<i data-i="tune"></i></button><div data-sync></div>')
        replace(",storeKey='american3000.v1',hom=", ",hom=")
        replace("JSON.parse(localStorage.getItem(storeKey))", "Study.read('words')")
        replace("localStorage.setItem(storeKey,snapshot());", "Study.save('words',JSON.parse(snapshot()));")
        replace("进度保存在当前浏览器里。更换设备、浏览器或移动文件前，先导出进度。",
                "点击右上角的 GitHub 图标登录，在手机和电脑上同步学习进度。未登录时只保存在本机。导入备份时会合并记录、收藏和笔记。")
        replace("音频在播放时加载，学习进度保存在当前浏览器里。", "音频在播放时加载。")
        replace("pop('恢复进度'", "pop('合并词汇进度'")
        replace("恢复后会替换当前浏览器里的学习进度。", "将合并已学词、收藏和笔记，同一个词保留学习日期较新的记录。学习位置与设置取自备份。")
        replace("btn('apply','确认恢复')", "btn('apply','确认合并')")
        replace("if(imported){state=loadProgress(imported);bookmark=state.at;imported=null;save();change('study');toast('进度已恢复')}", """if(imported){
  const next=loadProgress(imported);
  next.star=[...new Set([...state.star,...next.star])];
  next.senses={...state.senses,...next.senses};
  next.notes={...state.notes,...next.notes};
  for(const [id,mark] of Object.entries(state.h)){
   if(!next.h[id]||next.h[id].d<=mark.d)next.h[id]=mark
  }
  state=next;bookmark=state.at;imported=null;save();change('study');
  if(writable)toast('词汇进度已合并')
 }""")
        replace("\ndraw();\n", """
draw();
Study.listen('words',s=>{
 if(!valid(s))return;
 const moved=bookmark!==s.at,here=state.at;
 state=loadProgress(s);bookmark=state.at;
 if(looking||review)state.at=here;
 else if(moved){chosenUsage=null;example=0;historyOne=null}
 hidden=coverName(state);
 if(view==='study'||review){study();paintAudio()}
 else if(view!=='test'){nav();library()}
 else updateMetrics()
});
""")
    return text


def remove_glass(text):
    return re.sub(r"\n<!-- liquid-glass -->.*?<!-- /liquid-glass -->\n", "", text, count=1, flags=re.S)


def add_glass(text, embedded=False):
    """Use the same material and interaction code offline, with no network calls."""
    text = remove_glass(text)
    text = re.sub(r'(<meta name="theme-color" content=")#[0-9a-fA-F]+', r'\1#ffffff', text, count=1)
    if embedded:
        css = (DOCS / 'glass.css').read_text(encoding="utf-8")
        script = (DOCS / 'glass.js').read_text(encoding="utf-8")
        assets = f"<style>\n{css}</style>\n<script>\n{script}</script>"
    else:
        assets = '<link rel="stylesheet" href="../glass.css">\n<script defer src="../glass.js"></script>'
    return once(text, '</head>', f'\n<!-- liquid-glass -->\n{assets}\n<!-- /liquid-glass -->\n</head>')


def remove_comparison_assets(text):
    start, stop = "\n<!-- word-comparison -->", "<!-- /word-comparison -->"
    if start in text:
        begin = text.index(start)
        end = text.index(stop, begin) + len(stop)
        text = text[:begin] + text[end:].removeprefix("\n")
    return text


def add_comparisons(text, embedded=False):
    """Use one set of styles, hints and player bindings for both versions."""
    text = remove_comparison_assets(text).replace("+timeUsage(w)+", "+usageGuide(w)+")
    if "window.renderComparison?.(w)" not in text:
        text = once(text, "+list+card+'</div>'", "+list+card+(window.renderComparison?.(w) || '')+'</div>'")
        text = once(text, " case 'line':play(", " case 'contrast':play([i],'contrast'+i,state.repeat);break;\n case 'line':play(")
        text = once(text, ".eg summary,.eye-btn", ".eg summary,.contrast-card button,.eye-btn")
    if '+usageGuide(w)+sentence(w,example)' in text:
        text = once(text, '+usageGuide(w)+sentence(w,example)', '+sentence(w,example)')
        text = once(text, """+card+notebook.render(i)+'</div>';""",
                    """+card+'<div class="study-side">'+notebook.render(i)+usageGuide(w)+'</div></div>';""")
        text = once(text, ".eg summary,.contrast-card button", ".eg summary,.usage-guide button,.contrast-card button")
    if "case 'star':if(marked(i))" in text:
        start = text.index("case 'star':if(marked(i))")
        text = once(text, text[start:text.index("\n", start)], "case 'star':toggleFavorite(i,button);break;")
    if ".side-links button,.eye-btn" in text:
        text = once(text, ".side-links button,.eye-btn", ".side-links button,[data-x=star],.eye-btn")
    if "notebook.capture()" in text:
        # Older single-file lessons rebuilt the inline editor on every word.
        text = once(text, " const cursor=notebook.capture();\n", "")
        text = once(text, "notebook.restore(cursor);", "notebook.restore();")
        start = text.index(" if(e.target.closest('.notes-panel')){")
        end = text.index(" if(e.ctrlKey||e.altKey||e.metaKey", start)
        text = text[:start] + " if(e.target.closest('.notes-panel,.comment-pin,.comment-editor'))return;\n" + text[end:]
        text = once(text, "btn.setAttribute('aria-label',usageLabel(btn));",
                    "btn.setAttribute('aria-label',usageLabel(btn));\n annotations.schedule();")
        text = once(text, "badges.join('')", "badges.join(' ')")
        text = text.replace("每个词都可以记多条笔记，按 Ctrl 或 ⌘ 加回车也能保存。",
                            "选中单词、例句、跟读提示或场景，点气泡图标写留言。可以粘贴表格，按 Ctrl 或 ⌘ 加回车保存。"
                            "鼠标移到原文或留言上可查看连线。点留言里的引文能回到原文。")
    if "ratingControls.buttons()" not in text:
        text = once(text, """['n','m','k'].map(x=>'<button class="'+x+'" '+attr('rate',x)+'>'+I(x)+label[x]+'</button>').join('')""",
                    "ratingControls.buttons()")
        text = once(text, "fit();paintAudio();notebook.restore();",
                    "fit();paintAudio();notebook.restore();ratingControls.mount();")
        text = once(text, ".sentence-rate,.eg button", ".status button,.sentence-rate,.eg button")
        # Commit the score and resume position together before animating. Quiz answers stay immediate.
        text = once(text, "function mark(i,s){", "function mark(i,s,persist=true){")
        text = once(text, "][lv]:0)};save()", "][lv]:0)};if(persist)save()")
        text = once(text, "function rate(s){", "function rate(s){\n if(ratingControls.busy())return;")
        text = once(text, "bookmark};mark(i,s);", "bookmark};mark(i,s,false);")
        text = once(text, """ if(to!==undefined){openWord(to,false,true);return}
 if(!review&&!looking){bookmark=index.find(x=>x>i&&!status(x))??index.find(x=>!status(x))??i;save()}""",
                    """ if(!review&&!looking)bookmark=to??index.find(x=>x>i&&!status(x))??index.find(x=>!status(x))??i;
 save();updateMetrics();
 ratingControls.play(s,()=>advanceRating(i,arr,to))
}
function advanceRating(i,arr,to){
 if(to!==undefined){openWord(to,false,true);return}""")
    if 'class="word-lens"' not in text:
        # Every study render starts with one highlight on the current word.
        word_button = '<button class="wbtn" '
        text = once(text, word_button,
                    """'+(x===i?'<span class="word-lens" aria-hidden="true"></span>':'')+'""" + word_button)
    if 'data-x="learned"' not in text:
        # Enter the existing shelf with the filter already set, without first
        # rendering all words or carrying over a previous search and page.
        text = once(text, '<span class="metric learned" role="img">',
                    '<button type="button" class="metric learned" data-x="learned">')
        text = once(text, 'id="word-count"></b></small></span>', 'id="word-count"></b></small></button>')
        text = once(text, "'已学 '+marks.length+' / '+W.length]", "'已学 '+marks.length+' / '+W.length+'，查看已学词表']")
        text = once(text, 'function change(v){', "function change(v,initialFilter='all'){")
        text = once(text, "query='';filter='all';hidden=", "query='';filter=initialFilter;hidden=")
        text = once(text, " case 'search':change('words');",
                    " case 'learned':scope='group';change('words','seen');break;\n case 'search':change('words');")
        text = once(text, ".status button,.sentence-rate,.eg button",
                    "header .learned,#tabs button,.status button,.sentence-rate,.eg button")
    # Keep exported lessons on the same toolbar and inline definition layout as Pages.
    if '<body>' in text:
        text = once(text, '<body>', '<body data-course="words">')
    text = text.replace('rx="12" fill="#6246df"', 'rx="11" fill="#111827"', 1)
    if 'const inlineDef=' not in text:
        text = once(text, 'function definitions(w,original,i){', 'function definitions(w,original,i,skipParts=false){')
        text = once(text, 'return parts(w)+conjugations(w)', "return (skipParts?'':parts(w))+conjugations(w)")
        text = once(text, 'const defs=definitions(w,W[i],i);',
                    'const inlineDef=!w.senses||w.senses.length===1;\n const defs=definitions(w,W[i],i,inlineDef);')
        text = once(text, "</strong></div>'+bird", "</strong>'+(inlineDef?parts(w):'')+'</div>'+bird")
        text = once(text, "(w.list?' with-forms':'')", "(w.list?' with-forms':'')+(inlineDef?' inline-def':'')")
    if 'quickLookup.mount(' not in text:
        text = once(text, "function study(){\n nav();", "function study(){\n const previousFocus=document.activeElement;\n nav();")
        text = once(text, "ratingControls.mount();", "ratingControls.mount();quickLookup.mount(previousFocus);")
        text = once(text, "case 'search':change('words');$('#query').focus();break;",
                    "case 'search':if(!quickLookup.focus()){change('words');$('#query').focus()}break;")
        text = once(text, "header .learned,#tabs button", "header .learned,header [data-x=search],#tabs button")
    assets = ["", "<!-- word-comparison -->"]
    for file in ("compare.css", "contrasts.js", "sense-examples.js", "nuances.js", "usage-lessons.js",
                 "compare.js", "note-format.js", "annotations.js", "notes.js", "favorites.js",
                 "ratings.css", "ratings.js", "lookup.js", "lexicon.js", "senses.css", "senses.js"):
        style = file.endswith(".css")
        if embedded:
            tag = "style" if style else "script"
            contents = (DOCS / "words" / file).read_text(encoding="utf-8")
            assets.append(f"<{tag}>\n{contents}</{tag}>")
        else:
            digest = sha256((DOCS / "words" / file).read_bytes()).hexdigest()[:12]
            url = f"{file}?v={digest}"
            assets.append(f'<link rel="stylesheet" href="{url}">' if style else f'<script src="{url}"></script>')
    assets.extend(["<!-- /word-comparison -->", "</head>"])
    return once(text, "</head>", "\n".join(assets))


EXTRA = b'<script type="application/json" id="us-audio-'
LEXICON = DOCS / "words" / "lexicon.js"


def audio_tail(file, keys):
    for number, key in enumerate(keys):
        raw = file.readline()
        if (not raw.startswith(EXTRA + str(number).encode() + b'">')
                or sha256(raw).hexdigest() != key):
            raise ValueError(f"Missing or damaged supplemental pack {number}")
        yield raw
    end = file.read()
    if end.strip() != b"</body></html>":
        raise ValueError("Unexpected content after supplemental packs")
    yield end


def pack(text, kind, tail=None, output=None):
    kk = kind == "kk"
    text = remove_glass(text)
    if not kk:
        text = add_comparisons(text, embedded=True)
    text = add_glass(text, embedded=True)
    directory = DOCS / kind
    clips, begin, end = read_var(text, "AUDIO" if kk else "B")
    copy = remove_glass(text[:begin] + "@@audio@@" + text[end:])
    if not kk:
        copy = remove_comparison_assets(copy)
    if tail:
        # The standalone lesson ends just before the first supplemental pack.
        # The Pages copy loads these separately, so it only needs the footer.
        copy += "</body></html>\n"
    files = {}

    def store(encoded):
        payload = base64.b64decode(encoded, validate=True)
        if payload.startswith(b"RIFF") and payload[8:12] == b"WAVE":
            extension = "wav"
        elif payload.startswith(b"ID3") or (payload[0] == 255 and payload[1] & 224 == 224):
            extension = "mp3"
        else:
            raise ValueError("Unexpected audio type")
        digest = sha256(payload).hexdigest()
        path = f"audio/{digest[:2]}/{digest[2:22]}.{extension}"
        if path not in files:
            dest = directory / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            if not dest.exists():
                dest.write_bytes(payload)
            if dest.read_bytes() != payload:
                raise ValueError(f"Audio bytes differ at {path}")
            files[path] = digest
        assert files[path] == digest
        return path

    if kk:
        course = read_var(copy, "COURSE")[0]
        keys = {"s" + c["id"] for c in course["cards"]}
        keys.update(w["id"] for w in course["words"].values())
        keys.update(s["id"] for s in course["lines"])
        keys.update(k for pair in course["groups"] for k in pair["keys"])
        assert keys <= set(clips)
        for clip in clips.values():
            audio = clip.pop("data")
            clip["url"] = store(audio)
            # Lip animation uses the length of the original encoded sound.
            clip["encodedLength"] = len(audio)
        start = copy.index("const urls={};")
        stop = copy.index("const player=new Audio()", start)
        copy = copy[:start] + "function src(k){return AUDIO[k].url}\n" + copy[stop:]
        copy = once(copy, "AUDIO[keyFor(current)].data.length", "AUDIO[keyFor(current)].encodedLength")
        copy = once(copy, "原声已放进文件。", "原声在播放时加载。")
        copy = once(copy, "换浏览器或移动文件后可能看不到", "换浏览器或设备后不会自动同步")
        copy = once(copy, "无法播放，请用 Safari 或 Chrome 打开这个文件", "音频加载失败，请检查网络后重试")
        copy = once(copy, "可以把文件放在电脑上用 Chrome 或 Safari 打开。", "请用 Chrome 或 Safari 打开并允许麦克风访问。")
        copy = once(copy, "player.playbackRate=now==='self'?1:speed;", "player.defaultPlaybackRate=player.playbackRate=now==='self'?1:speed;")
        brand, section = "brand", '<nav class="navs"'
    else:
        words, examples, groups = read_var(copy, "[W,E,T]")[0]
        pairs = read_var((DOCS / 'words' / 'usage-lessons.js').read_text(encoding="utf-8"), 'guidedPairs')[0]
        if not all(0 <= row[3] < len(clips) for pair in pairs for row in pair[3:5]):
            raise ValueError("This standalone lesson lacks the usage recordings. Use the current offline HTML.")
        assert len(groups) == (len(words) + 9) // 10
        assert len({word["w"] for word in words}) == len(words)
        counts = {"words": len(words), "groups": len(groups), "examples": len(examples)}
        lex = read_var(LEXICON.read_text(), "senseData")[0]
        if len(lex["rows"]) != len(words) or lex["first"] != len(examples) or lex["base"] != len(clips):
            raise ValueError("The supplemental dictionary requires the original course IDs")
        counts["examples"] += len(lex["samples"])
        counts["definitions"] = sum(map(len, lex["rows"]))
        assert len(examples) == len(read_var(copy, "soundMap")[0]) == len(read_var(copy, "scenes")[0])
        assert all(0 <= w["a"] < len(clips) and all(0 <= i < len(examples) for i in w["e"]) for w in words)
        assert all(0 <= e[2] < len(clips) for e in examples)
        clips = [store(audio) for audio in clips]
        copy = once(copy, "const urls=new Map();", "")
        copy = once(copy, re.search(r"function source\(i\).*", copy)[0], "function source(i){return B[i]}")
        copy = once(copy, "全部练习可离线使用。点开来源链接才会联网。", "音频在播放时加载，学习进度保存在当前浏览器里。")
        copy = once(copy, "音频没播出来，请用 Safari 或 Chrome 打开。", "音频加载失败，请检查网络后重试。")
        copy = once(copy, "e.target.closest('button')", "e.target.closest('button,a')")
        copy = once(copy, "\ndraw();\n", "\ndraw();\nfunction showProgress(){if(location.hash==='#progress'){history.replaceState(null,'',location.pathname+location.search);settings()}}\nwindow.addEventListener('hashchange',showProgress);showProgress();\n")
        brand, section = "logo", '<div class="word-metrics"'
    copy = once(copy, '<button class="'+brand+'"', HOME + '<button class="'+brand+'"')
    copy = once(copy, section, "</div>\n" + section)
    copy = once(copy, "</style>", STYLE + "</style>")
    copy = once(copy, "</head>", '<link rel="icon" href="../icon.svg" type="image/svg+xml"></head>')
    copy = connect(copy, kind)
    if not kk:
        copy = add_comparisons(copy)
    copy = add_glass(copy)
    copy = once(copy, "@@audio@@", json.dumps(clips, ensure_ascii=False, separators=(",",":")))
    if "atob(" in copy or "/Users/" in copy or "file://" in copy:
        raise ValueError("Unexpected local resource")
    (directory / "index.html").write_text(copy, encoding="utf-8")
    if not kk:
        (DOCS.parent / "src/catalog.mjs").write_text(
            "// Generated with the word lesson by tools/prepare.py\n"
            f"export const catalog = {json.dumps(counts)};\n", encoding="utf-8"
        )
    def extras():
        for raw in tail:
            if output:
                output.write(raw)
            yield raw
    if output:
        output.write(text.encode())
    package(text, kind, clips, directory, extras() if tail else None)
    print(kind, len(clips), "references,", len(files), "audio files,", len(copy.encode()), "HTML bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--kk", type=Path)
    parser.add_argument("--words", type=Path)
    parser.add_argument("--standalone", type=Path, help="Also write updated standalone words HTML to a different file")
    args = parser.parse_args()
    if not (args.kk or args.words):
        parser.error("Provide --kk and/or --words")
    if args.kk:
        pack(args.kk.read_text(encoding="utf-8"), "kk")
    if args.words:
        if args.standalone and args.standalone.resolve() == args.words.resolve():
            parser.error("Choose a separate output file")
        with args.words.open("rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as mapped:
            start = mapped.find(EXTRA)
            if start < 0:
                raise ValueError("Use the updated multi-sense edition of the standalone lesson.")
            body = mapped[:start].decode()
            mapped.seek(start)
            keys = read_var(LEXICON.read_text(), "senseData")[0]["packs"]
            tail = audio_tail(mapped, keys)
            if args.standalone:
                with args.standalone.open("wb") as out:
                    pack(body, "words", tail, out)
            else:
                pack(body, "words", tail)
