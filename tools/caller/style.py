"""Stimme und Klang des Callers: Sprachsynthese, Betonung, Hall."""
import os, numpy as np, warnings; warnings.filterwarnings('ignore')
import pyworld as pw
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, lfilter
from kokoro_onnx import Kokoro
import onnxruntime as ort
SR=24000; HOP=5.0
MODEL=os.environ.get('KOKORO_DIR','.')
_k=None
def tts():
    global _k
    if _k is None:
        so=ort.SessionOptions(); so.intra_op_num_threads=1; so.inter_op_num_threads=1
        _k=Kokoro.from_session(ort.InferenceSession(f'{MODEL}/kokoro-v1.0.onnx',so,providers=['CPUExecutionProvider']),f'{MODEL}/voices-v1.0.bin')
        v=_k.get_voice_style
        # eigene Mischung aus mehreren synthetischen Stimmen
        _k.mix=(.55*v('bm_lewis')+.25*v('bm_george')+.20*v('am_fenrir')).astype(np.float32)
    return _k
def say(text,speed=1.0,phonemes=False):
    k=tts(); a,_=k.create(text,voice=k.mix,speed=speed,lang='en-gb',is_phonemes=phonemes)
    a=np.asarray(a,dtype=np.float64).ravel()
    e=np.abs(a)>.012; i=np.flatnonzero(e)
    return a[max(0,i[0]-360):i[-1]+1200]
def world(a):
    f,t=pw.harvest(a,SR,f0_floor=60,f0_ceil=350,frame_period=HOP); f=pw.stonemask(a,f,t,SR)
    return f,pw.cheaptrick(a,f,t,SR),pw.d4c(a,f,t,SR)
def longest_vowel(a,f,where='last',floor=.45):
    """Rahmen (von,bis) des kräftigsten stimmhaften Abschnitts; 'last' = letzter lange."""
    n=int(SR*HOP/1000); e=np.array([np.sqrt(np.mean(a[i*n:i*n+n]**2)+1e-12) for i in range(len(f))])
    e=np.convolve(e,np.ones(5)/5,'same'); on=(f>0)&(e>floor*e.max())
    runs=[];s=None
    for i,o in enumerate(list(on)+[False]):
        if o and s is None: s=i
        if not o and s is not None: runs.append((s,i)); s=None
    runs=[r for r in runs if r[1]-r[0]>=8] or runs
    return runs[-1] if where=='last' else max(runs,key=lambda r:r[1]-r[0])
def shape(a,pitch=1.0,stretch=1.0,hold=None,arc=0.,fall=0.,effort=0.,rasp=0.,clean=False,hold_at=None,flow=False):
    """hold: zusätzliche Sekunden auf dem Vokal; arc/fall: Tonhöhenbogen in Halbtönen."""
    f,sp,ap=world(a)
    if clean:  # Knacken nach dem letzten stimmhaften Laut abschneiden
        _,e=longest_vowel(a,f,floor=.08); f,sp,ap=f[:e+2],sp[:e+2],ap[:e+2]
    N=len(f); w=np.full(N,stretch)
    if hold:
        s,e=longest_vowel(a,f,'max'); m=s+int((e-s)*.25); q=s+int((e-s)*.75); q=max(q,m+2)
        if hold_at=='ty':  # Vokal vor dem letzten t, etwa in eighty: Ende des vorletzten stimmhaften Abschnitts
            v=np.flatnonzero(f>0); cut=v[np.flatnonzero(np.diff(v)>1)]; m,q=int(cut[-1])-18,int(cut[-1])-6
        elif hold_at:  # Anteile am ganzen stimmhaften Bereich
            v=np.flatnonzero(f>0); m,q=(int(v[0]+(v[-1]-v[0])*x) for x in hold_at)
        w[m:q]+=hold*1000/HOP/(q-m)
    if flow:  # leise Stellen im Inneren raffen, damit keine Wortpause entsteht
        n=int(SR*HOP/1000); e=np.array([np.sqrt(np.mean(a[i*n:i*n+n]**2)+1e-12) for i in range(N)]); e=np.nan_to_num(e); on=np.flatnonzero(e>.12*e.max())
        low=(e<=.12*e.max()); low[:on[0]]=low[on[-1]:]=False; w[low]*=.45
    pos=np.concatenate([[0],np.cumsum(w)]); M=int(pos[-1])
    src=np.interp(np.arange(M),pos,np.arange(N+1)).clip(0,N-1); i=src.astype(int); j=np.minimum(i+1,N-1); r=(src-i)[:,None]
    sp2=np.exp((1-r)*np.log(sp[i]+1e-16)+r*np.log(sp[j]+1e-16)); ap2=(1-r)*ap[i]+r*ap[j]
    f2=np.where((f[i]>0)&(f[j]>0),(1-r[:,0])*f[i]+r[:,0]*f[j],f[i])
    x=np.linspace(0,1,M); semi=arc*np.sin(np.pi*np.clip(x*1.05,0,1))-fall*np.clip((x-.75)/.25,0,1)**1.5
    rng=np.random.default_rng(3)
    jit=lfilter([.06],[1,-.94],rng.standard_normal(M))*.12*(1+2*rasp)
    vib=.18*np.sin(2*np.pi*5.2*np.arange(M)*HOP/1000)*(1 if hold else 0)
    if flow:  # ein einziger Melodiebogen über alles, von der eigenen Betonung bleibt nur ein Rest
        v=f2>0; base=np.median(f2[v]); semi=semi+np.interp(x,[0,.15,.62,.8,1],[-1,.5,2,1,-3])
        f2=np.where(v,base*(np.where(v,f2,base)/base).clip(.6,1.6)**.25,0)
    f2=np.where(f2>0,f2*pitch*2**((semi+jit+vib)/12),0)
    fr=np.linspace(0,SR/2,sp.shape[1])
    if effort: sp2=sp2*(10**(effort*np.interp(fr,[0,300,900,2600,3800,7000,12000],[-4,-2,1.5,6,5,1,-1])/10))
    y=pw.synthesize(f2,sp2.astype(np.float64,order='C'),np.clip(ap2,0,1).astype(np.float64,order='C'),SR,HOP)
    if rasp:  # Rauigkeit: Amplitude im halben Grundton-Takt
        F=np.repeat(f2,int(SR*HOP/1000))[:len(y)]; F=np.pad(F,(0,len(y)-len(F)))
        y=y*(1-rasp*.35*(1+np.sin(2*np.pi*np.cumsum(F/2)/SR))*(F>0))
    if clean: n=int(.06*SR); y[-n:]*=np.linspace(1,0,n)
    return y
_rng=np.random.default_rng(7)
def _ir():
    L=int(1.5*SR); t=np.arange(L)/SR; n=_rng.standard_normal(L)
    lo=sosfilt(butter(2,[180,1400],'band',fs=SR,output='sos'),n)*np.exp(-t*4.6)
    hi=sosfilt(butter(2,[1400,5000],'band',fs=SR,output='sos'),n)*np.exp(-t*8)
    h=(lo+hi*.8)*np.clip((t-.018)/.03,0,1); h/=np.sqrt((h**2).sum())
    for d,g in((.031,.30),(.047,.24),(.083,.20),(.121,.13)): h[int(d*SR)]+=g
    return h
IR=_ir()
def master(y,wet=.16,tail=.45,gain=.89):
    y=sosfilt(butter(2,90,'high',fs=SR,output='sos'),y); y/=np.abs(y).max()+1e-9
    env=np.sqrt(lfilter([.004],[1,-.996],y**2)+1e-9); y=y*(np.maximum(env,.02)/.2)**-.35   # Kompressor
    y=np.tanh(1.5*y/np.abs(y).max()); L=len(y)+int(tail*SR)
    w=fftconvolve(y,IR)[:L]; o=np.pad(y,(0,L-len(y)))+wet*w
    fade=int(.3*SR); o[-fade:]*=np.linspace(1,0,fade)**2
    rms=np.sqrt(np.mean(o[np.abs(o)>.03]**2)); o=o*(.17/rms); m=np.abs(o).max()
    return o*min(1,gain/m)
def join(*p):
    out=[]
    for q in p: out.append(np.zeros(int(q*SR)) if isinstance(q,(int,float)) else q)
    return np.concatenate(out)
