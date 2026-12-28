"""Original procedural soundtrack for Star Legion. No samples or external music.
Reproducible synthesis; 16/24-bar loops, stereo, 44.1 kHz, MP3 deliverables.
Requires NumPy, SciPy and FFmpeg. All waveforms, notes and drum sounds generated here.
"""
import math, subprocess, tempfile
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io.wavfile import write
ROOT=Path(__file__).resolve().parents[1]
SR=44100
rng=np.random.default_rng(20261228)
TAU=2*np.pi

def midi(n):return 440*2**((n-69)/12)
def pan(p):return np.array([math.sqrt((1-p)/2),math.sqrt((1+p)/2)])
def env(t,a,d,s,r,gate):
    return np.minimum(1,t/max(a,.001))*((1-s)*np.exp(-np.maximum(t-a,0)/max(d,.001))+s)*np.exp(-np.maximum(t-gate,0)/max(r/4,.001))
def lp(x,f):return sosfilt(butter(2,f,fs=SR,output='sos'),x)
def hp(x,f):return sosfilt(butter(2,f,fs=SR,btype='highpass',output='sos'),x)
class Mix:
    def __init__(self,bpm,bars):
        self.bpm=bpm; self.b=60/bpm; self.n=round(SR*self.b*4*bars); self.x=np.zeros((self.n,2)); self.w=np.zeros_like(self.x); self.bars=bars
    def add(self,s,start,amp,p=0,wet=0):
        ix=(round(start*self.b*SR)+np.arange(len(s)))%self.n
        z=s[:,None]*amp*pan(p)
        np.add.at(self.x,ix,z)
        if wet:np.add.at(self.w,ix,z*wet)
    def note(self,n,start,beats,kind,amp,p=0,wet=.1):
        f=midi(n); g=beats*self.b
        a,d,s,r={
          'bell':(.008,.18,.16,.28),'pluck':(.009,.10,.18,.13),'lead':(.022,.15,.68,.16),
          'pad':(.20,.46,.77,.60),'bass':(.008,.14,.5,.10),'dark':(.013,.25,.48,.19),
          'glass':(.022,.37,.27,.48),'brass':(.025,.10,.52,.21)}[kind]
        t=np.arange(round((g+r)*SR))/SR
        ph=TAU*f*t
        if kind=='bell': y=np.sin(ph+1.6*np.exp(-t*5)*np.sin(ph*2.01))+.23*np.sin(ph*3.004)*np.exp(-t*3)
        elif kind=='pluck': y=sum(np.sin(ph*k)*np.exp(-t*(2.4+.7*k))/k for k in range(1,8))+.25*np.sin(ph*.5)
        elif kind=='lead': y=.75*np.sin(ph+.28*np.sin(TAU*5*t))+.25*np.sin(2*ph)+.19*np.sin(3*ph+.15*np.sin(TAU*4.6*t))
        elif kind=='pad': y=sum((np.sin(ph*k*(1+.0027)) + np.sin(ph*k*(1-.0027)))/(2*k**1.65) for k in range(1,7))*.68
        elif kind=='bass': y=.8*np.sin(ph)+.27*np.sin(ph*2)+.15*np.sin(ph*3)*np.exp(-t*4)+.08*np.sin(ph*4)
        elif kind=='dark': y=sum(np.sin(ph*k+.1*np.sin(TAU*4*t))/(k**1.3) for k in range(1,8))*.65+.3*np.sin(ph*.5)
        elif kind=='glass': y=.74*np.sin(ph+1.2*np.exp(-t*2)*np.sin(ph*1.5))+.18*np.sin(ph*2.01)
        else: y=sum(np.sin(ph*k)*(.6+ .4*np.exp(-t*2*k))/(k**1.25) for k in range(1,8))*.68
        y*=env(t,a,d,s,r,g); y[-round(.009*SR):]*=np.linspace(1,0,round(.009*SR))
        self.add(y,start,amp,p,wet)
    def drum(self,kind,start,amp=1,p=0):
        dur={'kick':.27,'snare':.21,'hat':.075,'openhat':.23,'clap':.17,'tom':.23,'shaker':.10}[kind]
        t=np.arange(round(SR*dur))/SR
        ns=rng.standard_normal(len(t))
        if kind=='kick':
            ph=TAU*(48*t+91*.041*(1-np.exp(-t/.041)))
            y=(.91*np.sin(ph)*np.exp(-t*17)+.12*hp(ns,1700)*np.exp(-t*120))
        elif kind=='snare':
            y=.57*lp(hp(ns,700),8700)*np.exp(-t*22)+.44*np.sin(TAU*185*t)*np.exp(-t*37)+.16*hp(ns,3500)*np.exp(-t*46)
        elif kind in ('hat','openhat','shaker'):
            decay=57 if kind=='hat' else 17 if kind=='openhat' else 37
            y=.68*hp(ns,6200)*np.exp(-t*decay)+.13*np.sin(TAU*6890*t)*np.exp(-t*decay)
        elif kind=='clap':
            y=.5*lp(hp(ns,1000),6500)*(np.exp(-t*35)+.45*np.exp(-np.abs(t-.022)*120)+.28*np.exp(-np.abs(t-.038)*120))
        else:
            y=.73*np.sin(TAU*(86*t+80*.055*(1-np.exp(-t/.055))))*np.exp(-t*15)+.12*lp(ns,2400)*np.exp(-t*24)
        y[:100]*=np.linspace(0,1,100); y[-400:]*=np.linspace(1,0,400)
        self.add(y,start,amp,p,.10 if kind in ('snare','clap','tom') else .025)
    def finish(self,name):
        # Periodic stereo echo: everything wraps at the loop seam, rather than cutting reverb tails.
        wet=np.zeros_like(self.x)
        for sec,g,cross in [(0.037,.10,False),(.073,.09,True),(.117,.08,False),(.181,.075,True),(.243,.06,False),(.317,.045,True),(.407,.035,False),(.523,.026,True),(.679,.018,False)]:
            wet+=g*np.roll(self.w[:,::-1] if cross else self.w,round(sec*SR),axis=0)
        # Tempo-synchronized stereo delay.
        for beat,g in [(.75,.20),(1.5,.11),(2.25,.055)]:
            wet+=g*np.roll(self.w[:,::-1],round(beat*self.b*SR),axis=0)
        x=self.x+wet
        # Gentle compression and headroom, no clipped peaks.
        x=np.tanh(x*1.18)
        x*=.85/max(1e-9,np.max(np.abs(x)))
        rms=float(np.sqrt(np.mean(x*x)))
        if rms>.18:x*=.18/rms
        # tiny consistent declick only, not audible as a pause.
        k=100
        x[:k]*=np.linspace(0,1,k)[:,None];x[-k:]*=np.linspace(1,0,k)[:,None]
        out=ROOT/'assets'/f'music-{name}.mp3'
        with tempfile.TemporaryDirectory() as tmp:
            wav=Path(tmp)/'loop.wav'
            write(wav,SR,np.asarray(x*32767,dtype=np.int16))
            subprocess.run(['ffmpeg','-v','error','-y','-i',str(wav),'-c:a','libmp3lame','-b:a','96k','-write_xing','1',str(out)],check=True)
        print(name,round(self.n/SR,3),'s',out.stat().st_size,'bytes','rms',round(float(np.sqrt(np.mean(x*x))),3),'peak',round(float(np.max(np.abs(x))),3))

# Rising fourth and resolving step form an original little "starlight" motif.
def menu():
    m=Mix(108,16)
    chords=[(50,[62,66,69,73]),(47,[59,62,66,69]),(43,[55,59,62,66]),(45,[57,61,64,69]),
            (50,[62,66,69,73]),(49,[57,61,64,69]),(47,[59,62,66,69]),(43,[55,59,62,66]),
            (40,[52,55,59,62]),(43,[55,59,62,66]),(50,[62,66,69,73]),(45,[57,61,64,69]),
            (47,[59,62,66,69]),(43,[55,59,62,66]),(45,[57,61,64,69]),(45,[57,61,64,67])]
    phrases=[
      [(0,74,1), (1.5,78,.5),(2,81,1),(3.25,76,.5)],[(0,74,.75),(1,71,1),(2.5,73,.5),(3,74,.75)],
      [(0,78,1.5),(2,76,.75),(3,74,.75)],[(0,73,1.25),(2,76,.5),(2.75,81,.75)],
      [(0,74,.5),(0.75,76,.5),(1.5,78,.75),(2.5,81,1)],[(0,83,.75),(1,81,.5),(2,76,1.5)],
      [(0,78,1),(1.5,74,.5),(2,71,1.25)],[(0,74,1.5),(2.25,69,.75)],
      [(0,74,.75),(1,76,.75),(2.25,79,1.25)],[(0,81,.75),(1,78,.75),(2.5,74,1)],
      [(0,76,.5),(0.75,78,.75),(1.75,81,.75),(3,85,.75)],[(0,83,1),(1.5,81,.5),(2.25,76,1.25)],
      [(0,78,1),(1.25,74,.75),(2.5,71,1)],[(0,74,.75),(1,78,.75),(2,79,1.3)],
      [(0,81,1.25),(1.75,76,.75),(3,73,.75)],[(0,74,1),(1.5,73,.75),(2.5,69,1)]]
    for i,(root,ch) in enumerate(chords):
        b=i*4
        for j,n in enumerate(ch):m.note(n,b,3.8,'pad',.044,(-1)**j*.42,.6)
        for k in range(8):
            o=[0,2,1,3,2,1,3,1][k]
            m.note(ch[o]+(12 if k in (3,6) else 0),b+k*.5,.34,'bell',.06 if k%2 else .08,(-1)**k*.42,.58)
        m.note(root,b,1.65,'bass',.14,0,.10);m.note(root+7,b+2.25,1.1,'bass',.10,0,.10)
        for offset,n,dur in phrases[i]:
            m.note(n,b+offset,dur,'glass',.11,.08,.55)
        for j in range(4):
            m.drum('kick' if j in (0,2) else 'clap',b+j,.125 if j in (0,2) else .08)
            m.drum('shaker',b+j+.5,.047,(-1)**j*.45)
    m.finish('menu')

def race():
    m=Mix(124,16)
    chords=[(47,[59,62,66,69]),(43,[55,59,62,66]),(50,[62,66,69,73]),(45,[57,61,64,69]),
            (47,[59,62,66,69]),(43,[55,59,62,66]),(50,[62,66,69,73]),(45,[57,61,64,69]),
            (40,[52,55,59,62]),(43,[55,59,62,66]),(50,[62,66,69,73]),(45,[57,61,64,69]),
            (47,[59,62,66,69]),(43,[55,59,62,66]),(50,[62,66,69,73]),(45,[57,61,64,69])]
    seqs=[
      [(0,71,.5),(.75,74,.5),(1.5,78,.75),(2.5,76,.5),(3.25,74,.5)],
      [(0,74,.5),(1,78,.5),(1.75,79,.75),(2.75,78,.75)],
      [(0,81,.75),(1,76,.5),(1.75,78,.5),(2.5,74,1)],
      [(0,73,.5),(.75,76,.5),(1.5,81,.75),(2.75,78,.5),(3.5,76,.3)]]
    for i,(root,ch) in enumerate(chords):
        b=i*4
        for j,n in enumerate(ch):m.note(n,b,3.6,'pad',.036,(-1)**j*.46,.45)
        for j in range(8):
            m.note(ch[[0,2,1,3,2,0,1,2][j]]+12,b+j*.5,.22,'pluck',.055,(-1)**j*.35,.44)
        for k,beat in enumerate([0,.5,1.25,1.75,2.5,3,3.5]):
            n=root+[0,0,12,0,7,0,12][k]
            m.note(n,b+beat,.28,'bass',.15 if k in (0,3) else .12,0,.06)
        for offset,n,dur in seqs[i%4]:
            if i in (8,9,10,11):n-=7
            m.note(n,b+offset,dur,'lead',.11,.10,.38)
            if i>=12 and offset in (0,1.5,2.5):m.note(n-12,b+offset,dur,'lead',.038,-.23,.28)
        for j in range(4):
            m.drum('kick',b+j,.235 if j in (0,2) else .19)
            if j%2:m.drum('snare',b+j,.17,.0);m.drum('clap',b+j+.012,.08,.24)
            m.drum('hat',b+j+.5,.065,(-1)**j*.35)
            m.drum('hat',b+j+.75,.027,-.4)
        if i%4==3:
            m.drum('tom',b+3.5,.13,-.2);m.drum('openhat',b+3.75,.07,.45)
    m.finish('run')

def boss():
    m=Mix(144,24)
    chords=[(38,[50,53,57,62]),(34,[46,50,53,57]),(41,[53,57,60,64]),(36,[48,52,55,60]),
            (38,[50,53,57,62]),(34,[46,50,53,57]),(40,[52,55,58,62]),(33,[45,49,52,55])]
    seqs=[
      [(0,62,.65),(.75,65,.5),(1.5,69,.75),(2.5,67,.45),(3,65,.75)],
      [(0,65,.75),(1,62,.5),(2,70,.75),(3,69,.65)],
      [(0,72,.9),(1.25,69,.5),(2,65,.75),(3,67,.75)],
      [(0,67,.75),(.75,64,.5),(1.5,60,.75),(2.5,67,.75)]]
    for i in range(24):
        root,ch=chords[i%8]; b=i*4
        for j,n in enumerate(ch):m.note(n,b,3.9,'pad',.047,(-1)**j*.5,.4)
        pattern=[0,.5,.75,1.5,2,2.5,3,3.5]
        for k,beat in enumerate(pattern):
            n=root+(12 if k in (2,6) else 7 if k==4 else 0)
            m.note(n,b+beat,.23,'dark',.135,0,.06)
            if k%2==0:m.note(root-12,b+beat,.2,'bass',.105,0,.02)
        for j in range(8):
            m.note(ch[[0,1,2,1,0,2,3,2][j]]+12,b+j*.5,.22,'pluck',.047,(-1)**j*.42,.33)
        for offset,n,dur in seqs[i%4]:
            if i%8==6:n-=2
            if i%8==7:n=61 if offset<1 else 64 if offset<2 else 69
            if 8<=i<16:n-=12
            m.note(n,b+offset,dur,'brass',.125,.06,.3)
            if i>=16:m.note(n+12,b+offset,dur,'lead',.052,-.24,.24)
        for beat in [0,.75,2,2.75,3.5]:m.drum('kick',b+beat,.22)
        for beat in (1,3):m.drum('snare',b+beat,.19);m.drum('clap',b+beat+.01,.075,.23)
        for j in range(8):m.drum('hat',b+j*.5+.25,.059 if j%2==0 else .034,(-1)**j*.45)
        if i%4==3:
            for j in (2.5,3.25,3.75):m.drum('tom',b+j,.14,(j-3)*.5)
    m.finish('boss')

if __name__=='__main__':
    menu();race();boss()
