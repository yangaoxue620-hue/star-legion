"""从本版已验证工程生成可复现的离线包、源码包、静态入口和双哈希文件。仅使用 Python 标准库。"""
from pathlib import Path
from datetime import datetime
import csv
import hashlib
import io
import json
import sys
import zipfile

ROOT = Path(__file__).resolve().parent.parent
VERSION = json.loads((ROOT/'package.json').read_text(encoding='utf-8'))['version']
TITLE = f'星途军团-V{VERSION}'
GAME = TITLE+'.html'
LIGHT = TITLE+'-轻量离线'
FULL = TITLE+'-完整源码'
LIST = '文件清单.tsv'
STATIC = 'static-v'+VERSION+'/index.html'


def hashes(data):
    return hashlib.sha256(data).hexdigest(), hashlib.md5(data, usedforsecurity=False).hexdigest()


def tsv(rows):
    text = io.StringIO(newline='')
    writer = csv.writer(text, delimiter='\t', lineterminator='\n')
    writer.writerows(rows)
    return text.getvalue().encode('utf-8-sig')


def content(path):
    p = ROOT/path
    if p.is_symlink() or not p.is_file() or not p.resolve().is_relative_to(ROOT):
        raise ValueError(f'文件缺失或超出工程范围 {path}')
    return p.read_bytes()


def collect():
    paths = {GAME, 'index.html', 'package.json', 'README.md', '先读我.txt', 'LICENSE.txt',
             '数学模式设计.md', '美术与来源.md', 'AI协作说明.md', '发行信息.json'}
    for folder in ['src','css','assets','art-source','tools','music-source','tests','history','验收']:
        for p in (ROOT/folder).rglob('*'):
            if p.is_file() and '__pycache__' not in p.parts and not p.name.startswith('.') and p.name not in ['Thumbs.db','desktop.ini']:
                paths.add(p.relative_to(ROOT).as_posix())
    return {p:content(p) for p in sorted(paths)}


def build(out):
    out = out.resolve()
    if out.exists() and any(out.iterdir()):
        raise FileExistsError('请使用新的或空的交付目录')
    data = collect()
    meta = json.loads(data['发行信息.json'].decode('utf-8'))
    if meta['version'] != VERSION or hashes(data[GAME])[0] != meta['htmlSha256']:
        raise ValueError('单文件与本次验收基线不同，请确认发行信息')
    if not all(sum(p.endswith(ext) and p.startswith(prefix) for p in data)==n for prefix,ext,n in [
        ('art-source/','.png',17),('assets/','.webp',17),('assets/','.mp3',3)]):
        raise ValueError('美术或音乐数量异常')
    stamp = datetime.fromisoformat(meta['packTime']).timetuple()[:6]
    out.mkdir(parents=True,exist_ok=True)
    (out/STATIC).parent.mkdir()
    for rel in [GAME,STATIC]:
        (out/rel).write_bytes(data[GAME])
    inventory = [['压缩包','包内相对路径','字节','压缩字节','CRC32','SHA-256','MD5']]
    for name in [LIGHT,FULL]:
        body = {k:data[k] for k in [GAME,'先读我.txt','LICENSE.txt']} if name==LIGHT else dict(data)
        listing = [['包内相对路径（不含本清单）','字节','SHA-256','MD5']]
        for rel,v in sorted(body.items()):
            listing.append([rel,len(v),*hashes(v)])
        body[LIST] = tsv(listing)
        dest = out/(name+'.zip')
        with zipfile.ZipFile(dest,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
            for rel,v in sorted(body.items()):
                info = zipfile.ZipInfo(name+'/'+rel,stamp)
                info.create_system=3
                info.external_attr=0o100644<<16
                z.writestr(info,v,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
                member = z.getinfo(info.filename)
                inventory.append([dest.name,member.filename,len(v),member.compress_size,f'{member.CRC:08x}',*hashes(v)])
        with zipfile.ZipFile(dest) as z:
            if z.testzip() is not None:
                raise ValueError('ZIP CRC 错误')
        print(dest.name,len(body),'files,',dest.stat().st_size,'bytes')
    (out/'包内文件清单.tsv').write_bytes(tsv(inventory))
    release = [['交付文件','字节','SHA-256','MD5']]
    for rel in [LIGHT+'.zip',FULL+'.zip',GAME,STATIC,'包内文件清单.tsv']:
        v = (out/rel).read_bytes()
        release.append([rel,len(v),*hashes(v)])
    (out/'交付校验.tsv').write_bytes(tsv(release))
    for idx,filename in [(2,'SHA256SUMS.txt'),(3,'MD5SUMS.txt')]:
        lines=['{}  {}\n'.format(row[idx],row[0]) for row in release[1:]]
        (out/filename).write_text(''.join(lines),encoding='utf-8',newline='\n')


if __name__=='__main__':
    build(Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'release')
