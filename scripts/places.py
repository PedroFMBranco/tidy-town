"""Build docs/data/places: the list of towns that the search box reads, cut into small files by first letters.
   python3 scripts/places.py <folder with cities500.txt and admin1CodesASCII.txt from download.geonames.org/export/dump>
   One line per name: name, other name that also finds it, country code, region, latitude, longitude, population in thousands. Largest first.
   plain() and shard() must match docs/places.js."""
import re, shutil, sys, unicodedata
from collections import defaultdict
from pathlib import Path
SRC, OUT = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / 'docs/data/places'
FOLD = str.maketrans({'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'ı': 'i', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'þ': 'th', 'ə': 'e', 'ħ': 'h'})
def plain(s):
    s = ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if unicodedata.category(c) != 'Mn').translate(FOLD)
    return ' '.join(''.join(c if unicodedata.category(c)[0] in 'LNM' else ' ' for c in s).split())
def shard(key): return key[:2].replace(' ', '_').ljust(2, '_') if re.match('[a-z0-9]', key) else 'u%x' % (ord(key[0]) >> 8)
region = dict(l.split('\t')[:2] for l in (SRC / 'admin1CodesASCII.txt').read_text().splitlines())
files, count = defaultdict(list), 0
for line in (SRC / 'cities500.txt').read_text().splitlines():
    f = line.split('\t'); name, alts, lat, lon, code, cc, adm, pop = f[1], f[3], f[4], f[5], f[7], f[8], f[10], int(f[14] or 0)
    if code in ('PPLH', 'PPLQ', 'PPLW', 'PPLCH'): continue # no longer there
    own = plain(name); count += 1; keys = {own: ''}
    if f[2]: keys.setdefault(plain(f[2]), f[2])
    if pop >= 50000:
        for a in alts.split(',')[:120]:
            if len(a) < 2 or len(a) > 40 or (a.isupper() and len(a) < 5 and a.isascii()) or own.startswith(plain(a)): continue # airport codes, beginnings of the name
            keys.setdefault(plain(a), a)
    if pop >= 100000: # so that "angeles" finds Los Angeles
        words = name.replace('-', ' ').split()
        for i in range(1, len(words)):
            if len(words[i]) > 3: keys.setdefault(plain(' '.join(words[i:])), ' '.join(words[i:]))
    for k, alias in keys.items():
        if k: files[shard(k)].append((-pop, '\t'.join([name, alias, cc, region.get(f'{cc}.{adm}', ''), '%.3f' % float(lat), '%.3f' % float(lon), str(round(pop / 1000))])))
shutil.rmtree(OUT, ignore_errors=True); OUT.mkdir(parents=True)
for s, rows in files.items(): (OUT / f'{s}.txt').write_text('\n'.join(r for _, r in sorted(rows)))
sizes = sorted((p.stat().st_size for p in OUT.iterdir()), reverse=True)
print(count, 'places,', sum(len(r) for r in files.values()), 'names,', len(sizes), 'files,', round(sum(sizes) / 1e6, 1), 'MB, largest', [round(s / 1e3) for s in sizes[:8]], 'KB')
