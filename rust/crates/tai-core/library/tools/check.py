"""Runs the cases of cases.txt through the look-up and names every one that gives something else. Prints nothing else but a count."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from classify import HERE, Library
sys.stdout.reconfigure(encoding='utf-8')
lib = Library(); bad = n = 0
for i, l in enumerate(open(os.path.join(HERE, 'cases.txt'), encoding='utf-8'), 1):
    l = l.rstrip('\r\n')
    if not l or l.startswith('#'): continue
    kind, *p = l.split('\t'); n += 1
    if kind == 'app': r = lib.app(*p[:5]); got = [r.action, r.cls or '']; want = p[5:]
    elif kind == 'site': r = lib.site(p[0]); got = [r.action, r.cls or '']; want = p[1:]
    else: got = [lib.category(p[0], p[1], p[2].split())[0]]; want = p[3:]
    if got != want: bad += 1; print(f'cases.txt:{i}: {" | ".join(p)}: got {" ".join(got)}')
print(n, 'cases,', bad, 'wrong'); sys.exit(bool(bad))
