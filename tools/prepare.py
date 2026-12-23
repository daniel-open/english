"""Rebuild one or both web lessons from their standalone HTML files."""
import argparse
import base64
from hashlib import sha256
import json
from pathlib import Path
import re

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


def pack(text, kind):
    kk = kind == "kk"
    directory = DOCS / kind
    clips, begin, end = read_var(text, "AUDIO" if kk else "B")
    copy = text[:begin] + "@@audio@@" + text[end:]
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
        assert len(words) == 3000 and len(groups) == 300
        assert len(examples) == len(read_var(copy, "soundMap")[0]) == len(read_var(copy, "scenes")[0])
        assert all(0 <= w["a"] < len(clips) and all(0 <= i < len(examples) for i in w["e"]) for w in words)
        assert all(0 <= e[2] < len(clips) for e in examples)
        clips = [store(audio) for audio in clips]
        copy = once(copy, "const urls=new Map();", "")
        copy = once(copy, re.search(r"function source\(i\).*", copy)[0], "function source(i){return B[i]}")
        copy = once(copy, "全部练习可离线使用。点开来源链接才会联网。", "音频在播放时加载，学习进度保存在当前浏览器里。")
        copy = once(copy, "音频没播出来，请用 Safari 或 Chrome 打开。", "音频加载失败，请检查网络后重试。")
        copy = once(copy, "e.target.closest('button')", "e.target.closest('button,a')")
        copy = once(copy, "\ndraw();\n", "\ndraw();\nif(location.hash==='#progress')settings();\n")
        brand, section = "logo", '<nav id="tabs"'
    copy = once(copy, '<button class="'+brand+'"', HOME + '<button class="'+brand+'"')
    copy = once(copy, section, "</div>\n" + section)
    copy = once(copy, "</style>", STYLE + "</style>")
    copy = once(copy, "</head>", '<link rel="icon" href="../icon.svg" type="image/svg+xml"></head>')
    copy = once(copy, "@@audio@@", json.dumps(clips, ensure_ascii=False, separators=(",",":")))
    if "atob(" in copy or "/Users/" in copy or "file://" in copy:
        raise ValueError("Unexpected local resource")
    (directory / "index.html").write_text(copy, encoding="utf-8")
    print(kind, len(clips), "references,", len(files), "audio files,", len(copy.encode()), "HTML bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--kk", type=Path)
    parser.add_argument("--words", type=Path)
    args = parser.parse_args()
    if not (args.kk or args.words):
        parser.error("Provide --kk and/or --words")
    for kind, source in vars(args).items():
        if source:
            pack(source.read_text(encoding="utf-8"), kind)
