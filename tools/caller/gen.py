"""Erzeugt die englischen Ansagen als WAV: python gen.py <Teil 0-3> <Zielordner>"""
import sys,os,re,json
from style import *; import soundfile as sf
ONES='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS='x x twenty thirty forty fifty sixty seventy eighty ninety'.split()
def words(n):
    if n<20: return ONES[n]
    if n<100: return TENS[n//10]+(' '+ONES[n%10] if n%10 else '')
    return 'one hundred'+(' and '+words(n-100) if n>100 else '')
ORD=dict(one='first',two='second',three='third',five='fifth',eight='eighth',nine='ninth',twelve='twelfth',twenty='twentieth')
def ordw(n):
    w=words(n).split(); w[-1]=ORD.get(w[-1],w[-1]+'th'); return ' '.join(w)
A=[(0,0)]+[(d*m,1) for d in range(1,21) for m in(1,2,3)]+[(25,1),(50,1)]
V={a for a,_ in A}; SCORES=sorted({a+b+c for a in V for b in V for c in V})
OUT=[n for n in range(2,171) if n not in(159,162,163,165,166,168,169)]
def ph(t,lang='en-gb'): return tts().tokenizer.phonemize(t,lang=lang)
ENGLISH=set('Alex Andy Ben Benni Charlotte Chris Dave David Dennis Emily Harry Henry Jason Jessica Jessy Joe John Jonathan Josh Justin Kevin Kim Leon Luca Marvin Mike Nick Nico Patricia Patrick Phil Rebecca Rob Robin Roman Ronny Sam Samuel Steve Tim Tom Tommy Toni Tobi Vanessa Vincent Jo Max Felix Adam Daniel Martin Papa Mama Oliver Oskar Linda Lisa Laura Lara Lena Lina Mia Nina Anna Emma Ella Elena Diana Monika Sara Sarah Sabrina Sandra Sina Tina Marina Martina Marco Mario Milan Mila Simon Sofia Sophia Victor Viktor Viktoria Vera Verena Marcus Markus Paul Peter Thomas Christina Leo Noah'.split())
FIX=dict(Michael='mˈɪkaɛl',Michaela='mɪkaˈeɪlə',Nadine='nadˈiːn',Janine='ʒanˈiːn',Marcel='mɑːsˈɛl',Nicole='nɪkˈɒl',Pascal='paskˈal',Yvonne='ɪvˈɒn',Simone='sɪmˈəʊn',Rene='ɹənˈeɪ',Andre='ˈandɹeɪ',Jens='jˈɛns',Sven='svˈɛn',Tobi='tˈəʊbi',Mohammed='məʊhˈaməd',Josef='jˈəʊzɛf',Detlef='dˈɛtlɛf',Elisabeth='ɪlˈiːzəbɛt',Caroline='kaɹəlˈiːn',Stefan='ʃtˈɛfan',Stephan='ʃtˈɛfan',Sebastian='zəbˈastian',Manfred='mˈanfɹɛt',Bettina='bɛtˈiːnə',Luise='luːˈiːzə',Regina='ɹəɡˈiːnə',Alina='alˈiːnə',Annika='ˈanɪkə',Janina='janˈiːnə',Ramona='ɹəmˈəʊnə',Susanne='zuːzˈanə',Arthur='ˈɑːtʊə',Helena='hˈɛlənə',Elisa='ɛlˈiːzə',Emilia='ɛmˈiːliə',Luisa='luːˈiːzə',Birgit='bˈɪɹɡɪt',Gerrit='ɡˈɛɹɪt',Ingrid='ˈɪŋɡɹɪt',Mustafa='mˈʊstafə',Isabel='ˈiːzabɛl',Raphael='ɹˈafaɛl')
def raw_de(t):
    import phonemizer; tts()
    return phonemizer.phonemize(t,'de',preserve_punctuation=True,with_stress=True).strip()
def name_ph(n):
    if n in FIX: return FIX[n]
    if n in ENGLISH: return ph(n)
    p=raw_de(n)
    for a,b in(('ʁ','ɹ'),('ɾ','ɹ'),('r','ɹ'),('ɑ','a'),('pf','f'),('ɐ̯','ə'),('ɐ','ə'),('ç','ʃ'),('x','k'),('øː','ɜː'),('ø','ɜː'),('œ','ɜː'),('yː','uː'),('y','uː'),('ʏ','ʊ'),('oː','əʊ'),('eː','eɪ'),('ɔø','ɔɪ'),('\u0361',''),('ʔ','')): p=p.replace(a,b)
    return p.strip()
HUNDRED='hˈʌndɹɪdənd'  # „hundred and“ gebunden, sonst macht die Stimme davor eine Pause
def score(n):
    if n==0: return shape(say('No score.'),1.0,1.0,effort=.5,rasp=.15)
    if n==4: return shape(say('Four!',.85),1.05,1.1,effort=.55,rasp=.15)
    if n<100:
        x=n/100; return shape(say(words(n).capitalize()+'!'),1.05+.12*x,1.0,arc=.6*x,effort=.55,rasp=.15)
    if n==100: return shape(say('One hundred!'),1.25,1.08,arc=1.5,fall=1.5,effort=.8,rasp=.2)
    hot=(n-100)/80; h=.45 if n==180 else .2 if n>=170 else .08 if n>=140 else None
    return join(tight(shape(say('wˈɒn '+HUNDRED,phonemes=True),1.2+.12*hot,1.0,effort=.75+.25*hot,rasp=.2+.05*hot),end=True,floor=.2),.01,
        tight(shape(say(words(n-100)+'!'),1.25+.25*hot,1.0,hold=h,arc=1+hot,fall=1.5+1.5*hot,effort=.8+.2*hot,rasp=.2+.1*hot),start=True))
win=dict(pitch=1.25,stretch=1.0,hold=.2,arc=1,effort=.8,rasp=.2)
calm=dict(pitch=1.08,stretch=.97,effort=.55,rasp=.15)
def job(k):
    t,_,v=k.partition(':')
    if t=='s': return score(int(v))
    if t=='r':
        p=ph(f'you require {words(int(v))}.').replace('hˈʌndɹɪd and',HUNDRED)
        if 13<=int(v)%100<=19:  # -teen deutlich betonen, sonst klingt 118 wie 180
            i=p.rindex('t',0,p.rindex('iːn')); p=p[:i]+'tˈiːːn.' if 'ˈt' not in p[i-1:i+1] else p[:i]+'tiːːn.'
        return shape(say(p,.92,phonemes=True),**calm)
    if t in('wl','ws'):
        w='leg' if t=='wl' else 'set'; o=ordw(int(v))+' ' if v!='0' else ''
        return shape(say(f'Game shot! And the {o}{w},'),**win)
    if t in('l','S'):
        w='leg' if t=='l' else 'set'; return shape(say(speed=.9 if t=='l' else 1.0,text=f'{ordw(int(v)).capitalize() if v!="0" else "Next"} {w}.'),**calm)
    if t=='m': return shape(say(f'{words(int(v)).capitalize()} {"mark" if v=="1" else "marks"}.'),**calm)
    if t=='h': return shape(say(f'{words(int(v)).capitalize()} {"hit" if v=="1" else "hits"}.' if v!='0' else 'No hit.'),**calm)
    if t in 'atN' and v:
        p=ph('Player '+ONES[int(v[-1])]) if v.startswith('player') else name_ph(v.capitalize())
        if t=='a': return shape(say(p+',',phonemes=True),1.15,1.0,arc=.8,effort=.6,rasp=.15)
        if t=='t': return shape(say(p+' '+ph('to throw first.'),phonemes=True),1.12,.98,effort=.6,rasp=.15)
        for speed in(1.0,.92,.85,1.1):  # manche Namen geraten zu knarrig für die Tonhöhenerkennung
            try: return shape(say(p+'!',speed,phonemes=True),1.35,1.08,hold=.3,arc=1.5,fall=2,effort=.9,rasp=.25)
            except ValueError: pass
        raise ValueError(k)
    return {'gameon':lambda:shape(say('Game on!'),1.3,1.1,hold=.45,hold_at=(.65,.8),arc=1.5,fall=2,effort=.9,rasp=.25,clean=True),
      'match':lambda:join(shape(say('Game shot!'),**win),.12,shape(say('And the match,'),**win)),
      'gameshot':lambda:shape(say('Game shot!'),1.3,1.1,hold=.3,arc=1.5,fall=1.5,effort=.9,rasp=.25),
      'winner':lambda:shape(say('And the winner is,'),**calm),
      'welldone':lambda:shape(say('Well done!'),**win),
      'draw':lambda:shape(say("It's a draw."),**calm)}[k]()
NAMES=[n.lower() for n in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'names.txt'),encoding='utf-8').read().split()]+[f'player{i}' for i in range(1,5)]
KEYS=[f's:{n}' for n in SCORES]+[f'r:{n}' for n in OUT]+[f'{t}:{i}' for t in('wl','ws','l','S') for i in range(30)]+[f'm:{i}' for i in range(1,10)]+[f'h:{i}' for i in range(4)]+['gameon','match','gameshot','winner','welldone','draw']+[f'{t}:{n}' for n in NAMES for t in 'atN']
if __name__=='__main__':
    i=int(sys.argv[1]); out=sys.argv[2]; os.makedirs(out,exist_ok=True)
    for k in KEYS[i::4]:
        f=out+'/'+k.replace(':','_')+'.wav'
        if os.path.exists(f): continue
        try:
            y=master(job(k),tail=.7 if k in('s:180','gameon','gameshot') or k[0]=='N' else .4); sf.write(f+'.tmp',y,SR,format='WAV'); os.rename(f+'.tmp',f)
        except Exception as e: print('FEHLER',k,repr(e),flush=True)
    print('fertig',i)
