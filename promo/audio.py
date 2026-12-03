"""Mixes SFX + music bed for promo_reel.mp4 and muxes with _video.mp4 (run after: node capture.mjs)."""
import subprocess, json, os
import numpy as np, wave
HERE=os.path.dirname(os.path.abspath(__file__))
d=json.load(open(os.path.join(HERE,'_sfx.json'))); dur=d['dur']; sfx=d['sfx']; vid=os.path.join(HERE,'_video.mp4')
# ---------------- audio ----------------
SR=44100; L=int(dur*SR); rng=np.random.default_rng(3)
mix=np.zeros((L,2)); music=np.zeros((L,2))
def add(sig,t,g=1.0,pan=0.0,buf=None):
    buf=mix if buf is None else buf
    i=int(t*SR); j=min(L,i+len(sig)); s=sig[:j-i]*g
    buf[i:j,0]+=s*(1-pan)*.5*2**.5/1.4142; buf[i:j,1]+=s*(1+pan)*.5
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
    add(pad,t,1.0,buf=music)
    add(tone(55*2**(([0,-4,3,-2])[ci%4]/12),bar,.01,1.2)*.5,t,.5,buf=music)
    t+=bar; ci+=1
b=0.0; i=0
def kick(): n=int(.25*SR); x=np.arange(n)/SR; f=45+110*np.exp(-x*30); return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-x*12)
K=kick(); H=lp(noise(.04),.9)-lp(lp(noise(.04),.9),.2); H*=env(len(H),.001,.012)
while b<dur:
    if not (b>28.9 and b<29.4) and not (b>38.1 and b<38.6): add(K,b,.55,buf=music)
    add(H,b+beat/2,.12,.25,buf=music)
    b+=beat; i+=1
# ---- voiceover (vo/vo.json + vo/vo_clean.wav) with ducking ----
vj=os.path.join(HERE,'vo','vo.json')
if os.path.exists(vj):
    import wave as _w
    segs=json.load(open(vj))['seg']
    w=_w.open(os.path.join(HERE,'vo','vo_clean.wav')); vsr=w.getframerate()
    vx=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(float)/32768
    vo=np.zeros(L)
    for s0,s1,at in segs:
        a=vx[int(s0*vsr):int(s1*vsr)].copy(); f=int(.03*SR); a[:f]*=np.linspace(0,1,f); a[-f:]*=np.linspace(1,0,f)
        i=int(at*SR); j=min(L,i+len(a)); vo[i:j]+=a[:j-i]
    e=np.abs(vo); k=int(.25*SR); e=np.convolve(e,np.ones(k)/k,'same'); act=np.clip(e/0.02,0,1)
    k2=int(.3*SR); act=np.convolve(act,np.ones(k2)/k2,'same')
    music*= (1-0.72*act)[:,None]; mix*= (1-0.45*act)[:,None]
    mix+=music; mix[:,0]+=vo*0.8; mix[:,1]+=vo*0.8
else:
    mix+=music
mix=np.tanh(mix*1.1)*.92
fade=int(.8*SR); mix[-fade:]*=np.linspace(1,0,fade)[:,None]
wav=os.path.join(HERE,'_audio.wav')
with wave.open(wav,'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix*32767).astype('<i2').tobytes())
out=os.path.join(HERE,'promo_reel.mp4')
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',vid,'-i',wav,'-c:v','copy','-af','loudnorm=I=-14:TP=-1.2:LRA=9','-ar','48000','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart',out],check=True)
os.remove(vid); os.remove(wav); os.remove(os.path.join(HERE,'_sfx.json'))
print('saved',out)
