"""Mixes SFX + music bed for promo_reel.mp4 and muxes with _video.mp4 (run after: node capture.mjs)."""
import subprocess, json, os
import numpy as np, wave
HERE=os.path.dirname(os.path.abspath(__file__))
d=json.load(open(os.path.join(HERE,'_sfx.json'))); dur=d['dur']; sfx=d['sfx']; vid=os.path.join(HERE,'_video.mp4')
# ---------------- audio ----------------
SR=44100; L=int(dur*SR); rng=np.random.default_rng(3)
mix=np.zeros((L,2))
def add(sig,t,g=1.0,pan=0.0):
    i=int(t*SR); j=min(L,i+len(sig)); s=sig[:j-i]*g
    mix[i:j,0]+=s*(1-pan)*.5*2**.5/1.4142; mix[i:j,1]+=s*(1+pan)*.5
def env(n,a,d): x=np.arange(n)/SR; return np.minimum(1,x/max(a,1e-4))*np.exp(-x/d)
def tone(f,dur,a=.005,d=.2): n=int(dur*SR); x=np.arange(n)/SR; return np.sin(2*np.pi*f*x)*env(n,a,d)
def noise(dur): return rng.standard_normal(int(dur*SR))
def lp(x,k): # simple one-pole low-pass
    y=np.empty_like(x); acc=0.0
    for i,v in enumerate(x): acc+=k*(v-acc); y[i]=acc
    return y
key=[lp(noise(.03),.5)*env(int(.03*SR),.001,.008) for _ in range(6)]
click=lp(noise(.02),.7)*env(int(.02*SR),.0005,.004)
def whoosh():
    n=int(.55*SR); x=np.linspace(0,1,n); s=noise(.55); out=np.empty(n); acc=0
    for i in range(n): k=.02+.25*np.sin(np.pi*x[i])**2; acc+=k*(s[i]-acc); out[i]=acc
    return out*np.sin(np.pi*x)**1.5*2.2
WH=whoosh()
def pop(): n=int(.12*SR); x=np.arange(n)/SR; f=520+900*x/.12; return np.sin(2*np.pi*np.cumsum(f)/SR)*env(n,.002,.04)
def shutter(): return np.concatenate([lp(noise(.035),.6)*env(int(.035*SR),.001,.01),np.zeros(int(.05*SR)),lp(noise(.05),.4)*env(int(.05*SR),.001,.015)])
def rise(): n=int(1.4*SR); x=np.arange(n)/SR; f=80+120*x; return np.sin(2*np.pi*np.cumsum(f)/SR)*np.minimum(1,x/1.2)*np.exp(-np.maximum(0,x-1.2)*20)*.6
ding=tone(1318.5,1.4,.002,.35)+.6*tone(1975.5,1.4,.002,.25)
for i,(t,k) in enumerate(sfx):
    if k=='key': add(key[i%6],t,.35,rng.uniform(-.3,.3))
    elif k=='click': add(click,t,.9)
    elif k=='whoosh': add(WH,t,.32)
    elif k=='pop': add(pop(),t,.35)
    elif k=='shutter': add(shutter(),t,.55)
    elif k=='rise': add(rise(),t,.5)
    elif k=='ding': add(ding,t,.4)
    elif k=='step': add(lp(noise(.09),.08)*env(int(.09*SR),.004,.03)*3,t,.5)
    elif k=='sparkle':
        for j,f in enumerate([1568,2093,2637,3136]): add(tone(f,.5,.002,.12),t+j*.045,.12)
# music bed: 100 bpm, Am–F–C–G pad + kick + hats, hook hit at 0
bpm=104; beat=60/bpm
chords=[[220,261.6,329.6],[174.6,220,261.6],[196*1.3348,261.6*1.0,329.6],[196,246.9,293.7]]
chords[2]=[130.8*2,164.8*2,196*2]
bar=beat*4
t=0.0; ci=0
while t<dur:
    n=int(bar*SR); x=np.arange(n)/SR; pad=np.zeros(n)
    for f in chords[ci%4]:
        for det in (-.6,.6): pad+=np.sin(2*np.pi*(f+det)*x)+.25*np.sin(2*np.pi*2*(f+det)*x)
    pad*=np.minimum(1,x/.25)*np.minimum(1,(bar-x)/.3)*.035
    add(pad,t,1.0)
    add(tone(55*2**(([0,-4,3,-2])[ci%4]/12),bar,.01,1.2)*.5,t,.5)
    t+=bar; ci+=1
b=0.0; i=0
def kick(): n=int(.25*SR); x=np.arange(n)/SR; f=45+110*np.exp(-x*30); return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-x*12)
K=kick(); H=lp(noise(.04),.9)-lp(lp(noise(.04),.9),.2); H*=env(len(H),.001,.012)
while b<dur:
    if not (b>28.9 and b<29.4) and not (b>36.9 and b<37.4): add(K,b,.55)
    add(H,b+beat/2,.12,.25)
    b+=beat; i+=1
mix=np.tanh(mix*1.2)*.9
fade=int(.8*SR); mix[-fade:]*=np.linspace(1,0,fade)[:,None]
wav=os.path.join(HERE,'_audio.wav')
with wave.open(wav,'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix*32767).astype('<i2').tobytes())
out=os.path.join(HERE,'promo_reel.mp4')
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',vid,'-i',wav,'-c:v','copy','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart',out],check=True)
os.remove(vid); os.remove(wav); os.remove(os.path.join(HERE,'_sfx.json'))
print('saved',out)
