"""Regenerates src/core/data/skillIcons.json: where the game shows each skill's picture.

Usage: python3 scripts/gen-skill-icons.py /path/to/sunflower-land
Only addresses are kept, never the pictures: the app loads them from the game's
servers when it shows them (game-assets for the protected art, the game repository
at this exact commit for the rest). Same rule as the game's skill book: the skill's
image, else the icon of what it boosts, else its tree's icon.
"""
import re, json, sys, subprocess, pathlib
G=sys.argv[1].rstrip('/')+'/'
GA='https://sunflower-land.com/game-assets'
SHA=subprocess.check_output(['git','-C',G,'rev-parse','HEAD'],text=True).strip()
RAW=f'https://raw.githubusercontent.com/sunflower-land/sunflower-land/{SHA}/'

def imports(path):
    s=open(G+path).read()
    m={}
    for v,p in re.findall(r'import (\w+) from "([^"]+)";', s):
        if p.startswith('assets/'): m[v]=RAW+'src/'+p
        elif p.startswith('public/'): m[v]=RAW+p
    return m

def parse_obj(s):
    """flatten nested object literal of 'key: value,' into dotted paths -> raw value text"""
    out={}; stack=[]
    for line in s.split('\n'):
        t=line.strip()
        m=re.match(r'^"?([\w\- \'&]+?)"?\s*:\s*\{\s*$', t)
        if m: stack.append(m.group(1)); continue
        if t.startswith('}'):
            if stack: stack.pop()
            continue
        m=re.match(r'^"?([\w\- \'&]+?)"?\s*:\s*(.+?),?$', t)
        if m and stack: out['.'.join(stack+[m.group(1)])]=m.group(2).rstrip(',')
    return out

pl=open(G+'src/features/island/plots/lib/plant.ts').read()
CROPIMG=dict(re.findall(r'\n  "?([\w ]+?)"?: "([a-z_]+)",', pl[pl.index('export const IMAGES'):pl.index('export const CROP_LIFECYCLE')]))
sun=open(G+'src/assets/sunnyside.ts').read()
sun=sun[sun.index('export const SUNNYSIDE = {')+len('export const SUNNYSIDE = {'):]
SUN=parse_obj(sun)
def val(expr, imp):
    expr=expr.strip()
    m=re.fullmatch(r'`\$\{CONFIG\.PROTECTED_IMAGE_URL\}([^`]+)`', expr)
    if m: return GA+m.group(1)
    if expr.startswith('SUNNYSIDE'):
        k=re.sub(r'\?','',expr)[len('SUNNYSIDE.'):]
        k=re.sub(r'\["([^"]+)"\]', r'.\1', k)
        v=SUN.get(k)
        return val(v, {}) if v else None
    m=re.fullmatch(r'CROP_LIFECYCLE\["[^"]+"\]\.(\w+)\.(\w+)', expr)
    if m: return f"{GA}/crops/{CROPIMG.get(m.group(1), m.group(1).lower())}/{m.group(2) if m.group(2)!='ready' else 'plant'}.png"
    m=re.fullmatch(r'ITEM_DETAILS(?:\.(\w+)|\[\s*"([^"]+)"\s*\])\.image', expr)
    if m: return item(m.group(1) or m.group(2))
    if re.fullmatch(r'\w+', expr): return imp.get(expr)
    return None

IMG=imports('src/features/game/types/images.ts')
imgs=open(G+'src/features/game/types/images.ts').read()
def item(name):
    i=imgs.find(f'\n  "{name}": {{')
    if i<0: i=imgs.find(f'\n  {name}: {{')
    if i<0: return None
    m=re.search(r'image: ([^\n]+?),?\n', imgs[i:i+800])
    return val(m.group(1), IMG) if m else None

SC=open(G+'src/features/bumpkins/components/revamp/SkillCategoryList.tsx').read()
SCI=imports('src/features/bumpkins/components/revamp/SkillCategoryList.tsx')
blk=SC[SC.index('export const SKILL_TREE_ICONS'):]; blk=blk[:blk.index('};')]
TREE={k:val(v.strip(),SCI) for k,v in re.findall(r'\n  "?([\w &]+?)"?: ([^\n]+),', blk)}
s=open(G+'src/features/game/types/bumpkinSkills.ts').read()
SK=imports('src/features/game/types/bumpkinSkills.ts')
body=s[s.index('export const BUMPKIN_REVAMP_SKILL_TREE'):]
body=body[:body.index('\n};')]
blocks=re.split(r'\n  (?=["A-Z])', body)
res={}
for b in blocks[1:]:
    n=re.search(r'name: "([^"]+)"', b)
    m=re.search(r'\n    image:\s*([^\n]+?),?\n', b)
    if not n: continue
    expr=m.group(1) if m else ''
    url=val(expr, SK) if expr else None
    if not url:
        bi=re.search(r'buff: \{.*?boostedItemIcon:\s*([^\n]+?),?\n', b, re.S)
        if bi and 'debuff' not in b[:bi.start()].split('buff: {')[-1]: url=val(bi.group(1), SK)
    if not url:
        tr=re.search(r'tree: "([^"]+)"', b).group(1)
        url=TREE.get(tr)
    res[n.group(1)]=url or ('?'+expr)
# tree icons
trees=TREE
miss=[k for k,v in res.items() if v.startswith('?')]
extra={n:item(n) for n in ['Ascension Shard','Ascension Crystal']}
extra['Skill Point']=SK.get('powerup')
out=pathlib.Path(__file__).resolve().parent.parent/'src/core/data/skillIcons.json'
json.dump({'skills':res,'trees':TREE,'items':extra}, open(out,'w'), indent=0, ensure_ascii=False)
print(len(res),'skills,',len(miss),'without picture')
