"""复核自己生成且可信的本地发行包。会执行包内代码。使用全新复核目录，保留日志和解压内容。"""
import csv
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

from release import GAME, FULL, LIGHT, LIST, STATIC, hashes


def need(condition, name):
    if not condition:
        raise ValueError(name)


def unpack(package, folder, records):
    rows=[r for r in records if r[0]==package.name]
    with zipfile.ZipFile(package) as z:
        need(z.testzip() is None, 'ZIP CRC')
        need(len(z.infolist())==len(rows)==len(set(z.namelist())), '成员数量')
        for row,info in zip(rows,z.infolist()):
            name=info.filename
            p=folder/name
            need(name.startswith(package.stem+'/') and '\\' not in name and ':' not in name and
                 not any(x in ('','.','..') for x in name.split('/')) and
                 p.resolve().is_relative_to(folder), '成员路径')
            b=z.read(info)
            need(row[1:]==[name,str(len(b)),str(info.compress_size),f'{info.CRC:08x}',*hashes(b)],name)
            p.parent.mkdir(parents=True,exist_ok=True)
            with p.open('xb') as f:
                f.write(b)
    directory=folder/package.stem
    inventory=read_table(directory/LIST)
    need(len(inventory)==len(rows)-1,'清单数量')
    for rel,n,digest,md5 in inventory:
        file=directory/rel
        need(file.resolve().is_relative_to(directory),'清单路径')
        content=file.read_bytes()
        need((int(n),digest,md5)==(len(content),*hashes(content)),rel)
    print('ZIP OK',package.name,len(rows),'members')
    return directory


def read_table(file):
    return list(csv.reader(io.StringIO(file.read_text('utf-8-sig')),delimiter='\t'))[1:]


def verify(out,work,with_browser=True):
    work.mkdir(parents=True,exist_ok=False)
    evidence=work/'evidence'
    evidence.mkdir()
    report={'checks':[],'packages':{},'pass':False}
    def save():
        (evidence/'verify.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    rows=read_table(out/'包内文件清单.tsv')
    need({row[0] for row in rows}=={LIGHT+'.zip',FULL+'.zip'},'外部清单')
    for rel,n,sha,md5 in read_table(out/'交付校验.tsv'):
        file=out/rel
        need(file.resolve().is_relative_to(out),'交付文件路径')
        data=file.read_bytes()
        need((int(n),sha,md5)==(len(data),*hashes(data)),rel)
        report['packages'][rel]={'bytes':len(data),'sha256':sha,'md5':md5}
    need(set(report['packages'])=={LIGHT+'.zip',FULL+'.zip',GAME,STATIC,'包内文件清单.tsv'},'发行项')
    light=unpack(out/(LIGHT+'.zip'),work,rows)
    full=unpack(out/(FULL+'.zip'),work,rows)
    report['members']={n:sum(r[0]==n+'.zip' for r in rows) for n in [LIGHT,FULL]}
    save()
    expected=(out/GAME).read_bytes()
    need(all(f.read_bytes()==expected for f in [light/GAME,full/GAME,out/STATIC]),'发行单文件一致')
    report['htmlSha256']=hashes(expected)[0]
    env=dict(os.environ,LEGION_QA=str(evidence),NO_COLOR='1',PYTHONUTF8='1')
    env['PYTHON']=sys.executable
    scratch=work/'tmp'
    scratch.mkdir()
    env['TEMP']=env['TMP']=str(scratch)
    def run(label,cmd,cwd):
        f=evidence/(label+'.txt')
        with f.open('wb') as out_file:
            r=subprocess.run(cmd,cwd=cwd,env=env,stdout=out_file,stderr=subprocess.STDOUT)
        report['checks'].append({'name':label,'exit':r.returncode})
        save()
        if r.returncode:
            print(f.read_text('utf-8',errors='replace')[-2200:])
            raise RuntimeError(label)
        print(label,'OK',flush=True)

    # 只复制游戏构建必要输入，无预制 HTML、测试、验收资料、PNG、打包产物。
    isolated=work/'minimal'
    isolated.mkdir()
    for folder in ['src','assets','css']:
        shutil.copytree(full/folder,isolated/folder)
    for rel in ['package.json','index.html','tools/build.mjs','tools/stage.mjs']:
        (isolated/rel).parent.mkdir(exist_ok=True)
        shutil.copyfile(full/rel,isolated/rel)
    need(not (isolated/GAME).exists(),'空白重建起点')
    def restricted(base,script):
        return ['node','--permission','--allow-fs-read='+str(base),'--allow-fs-write='+str(base),script]
    run('minimal-build',restricted(isolated,'tools/build.mjs'),isolated)
    run('minimal-stage',restricted(isolated,'tools/stage.mjs'),isolated)
    need((isolated/GAME).read_bytes()==expected==(isolated/STATIC).read_bytes(),'最小源码自举')
    # 完整包内的预制 HTML 另存于复核工作目录，再从解压出的工程重建。
    original=full/GAME
    destination=work/'as-packed.html'
    need(original.resolve().is_relative_to(work) and destination.resolve().is_relative_to(work) and not destination.exists(),'原件存放路径')
    original.rename(destination)
    run('full-build',restricted(full,'tools/build.mjs'),full)
    need((full/GAME).read_bytes()==destination.read_bytes()==expected,'完整重建')
    run('full-stage',restricted(full,'tools/stage.mjs'),full)
    need((full/STATIC).read_bytes()==expected,'完整静态站点')
    run('unit-rebuilt',['node','--test','--test-reporter=spec','tests/*.test.mjs'],full)
    run('repackage',[sys.executable,'-B','tools/release.py',str(work/'repacked')],full)
    for rel in [LIGHT+'.zip',FULL+'.zip',GAME,STATIC,'包内文件清单.tsv','交付校验.tsv','SHA256SUMS.txt','MD5SUMS.txt']:
        need((work/'repacked'/rel).read_bytes()==(out/rel).read_bytes(),'重复发行不同 '+rel)
    report['reproducible']=True
    report['nodeReadScope']='Only the extracted project or minimal copied inputs for the build and stage commands'
    if with_browser:
        run('browser-offline',['node','tests/package-browser.mjs',str(light/GAME),str(full/'index.html'),
            str(isolated/GAME),str(out/STATIC),str(out/GAME)],full)
        details=json.loads((evidence/'logs/package-browser.json').read_text('utf-8'))
        need(details['pass'] and len(details['results'])==5,'解压入口验收')
        report['offlineEntries']=[r['label'] for r in details['results']]
    report['pass']=True
    save()
    print('PASS',report['htmlSha256'])


if __name__=='__main__':
    if len(sys.argv)<3:
        raise SystemExit('python -B tools/verify_release.py 发行目录 全新复核目录 [--no-browser]')
    verify(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve(),'--no-browser' not in sys.argv[3:])
