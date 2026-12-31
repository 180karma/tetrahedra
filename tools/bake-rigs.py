#!/usr/bin/env python3
"""Reads the Mixamo clips in rigs/ and bakes the ones the films use for the game's own skeleton.

  python3 tools/bake-rigs.py scan            what the hands do in every clip (to find a pose)
  python3 tools/bake-rigs.py bake out.js     writes `const MOCAP_DATA={...}` for the clips in CLIPS

A clip becomes, for each joint of buildEnemyMesh, a rotation relative to its parent joint, 15 times a second. Mixamo faces +Z and the
game -Z; the rig's rest is a T and the game's hangs its arms, so arms and legs are rebuilt from where the bones point and which way the
elbow or knee folds, not copied angle for angle."""
import sys,struct,zlib,glob,os,base64,json
import numpy as np
HERE=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','rigs')
def read(path):
    b=open(path,'rb').read();ver=struct.unpack_from('<I',b,23)[0];big=ver>=7500;H=struct.Struct('<QQQB' if big else '<IIIB')
    def prop(p):
        t=chr(b[p]);p+=1
        if t in 'YCIFDL':
            f={'Y':'<h','C':'<?','I':'<i','F':'<f','D':'<d','L':'<q'}[t];return struct.unpack_from(f,b,p)[0],p+struct.calcsize(f)
        if t in 'SR':
            n=struct.unpack_from('<I',b,p)[0];return b[p+4:p+4+n],p+4+n
        n,enc,c=struct.unpack_from('<III',b,p);p+=12;raw=b[p:p+c];raw=zlib.decompress(raw) if enc else raw
        return np.frombuffer(raw,{'f':'<f4','d':'<f8','l':'<i8','i':'<i4','b':'?'}[t]),p+c
    def node(p):
        end,n,_,ln=H.unpack_from(b,p)
        if end==0:return None,p+H.size
        q=p+H.size;name=b[q:q+ln].decode();q+=ln;P=[]
        for _ in range(n):v,q=prop(q);P.append(v)
        K=[]
        while q<end:
            k,q=node(q)
            if k is None:break
            K.append(k)
        return (name,P,K),end
    p=27;out=[]
    while p<len(b)-200:
        k,p=node(p)
        if k is None:break
        out.append(k)
    return out
kid=lambda n,name:[k for k in n[2] if k[0]==name]
def eul(d):   # XYZ order, degrees: R = Rz Ry Rx
    x,y,z=np.radians(d);cx,sx,cy,sy,cz,sz=np.cos(x),np.sin(x),np.cos(y),np.sin(y),np.cos(z),np.sin(z)
    return np.array([[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],[sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],[-sy,cy*sx,cy*cx]])
TICK=46186158000
class Clip:
    def __init__(s,path):
        T={n[0]:n for n in read(path)};obj=T['Objects'];M={};s.C={};nodes={};s.path=path
        for m in kid(obj,'Model'):
            name=m[1][1].split(b'\0')[0].decode().split(':')[-1];name=__import__('re').sub(r'^mixamorig\d*','',name);P={p[1][0].decode():p[1][4:] for p in kid(kid(m,'Properties70')[0],'P')}
            M[m[1][0]]={'name':name,'t':np.array(P.get('Lcl Translation',[0,0,0])[:3],float),'r':np.array(P.get('Lcl Rotation',[0,0,0])[:3],float),'pre':np.array(P.get('PreRotation',[0,0,0])[:3],float),'type':m[1][2],'par':None}
        curves={c[1][0]:(kid(c,'KeyTime')[0][1][0]/TICK,kid(c,'KeyValueFloat')[0][1][0]) for c in kid(obj,'AnimationCurve')}
        cn={c[1][0]:c[1][1].split(b'\0')[0].decode() for c in kid(obj,'AnimationCurveNode')};own={};s.an={};layers=[]
        for c in T['Connections'][2]:
            t,a,d=c[1][0].decode(),c[1][1],c[1][2]
            if t=='OO' and a in M and d in M:M[a]['par']=d
            if t=='OP' and a in cn and d in M:own.setdefault(a,(d,c[1][3].decode()))
        for c in T['Connections'][2]:
            if c[1][0]==b'OP' and c[1][1] in curves and c[1][2] in own:
                d,pr=own[c[1][2]];key=(M[d]['name'],pr,'XYZ'.index(c[1][3].decode()[-1]));q=curves[c[1][1]]
                if key not in s.an or len(q[0])>len(s.an[key][0]):s.an[key]=q
        s.M=M;s.by={m['name']:m for m in M.values() if m['type']==b'LimbNode'}
        s.dur=max([c[0][-1] for c in s.an.values()] or [0])
    def pose(s,t,rest=False):
        G={}
        def go(m):
            if m['name'] in G and m is s.by.get(m['name']):return G[m['name']]
            tr,ro=m['t'].copy(),m['r'].copy()
            if not rest:
                for i in range(3):
                    for a,pr in ((tr,'Lcl Translation'),(ro,'Lcl Rotation')):
                        c=s.an.get((m['name'],pr,i))
                        if c is not None:a[i]=np.interp(t,c[0],c[1])
            else:ro=np.zeros(3)
            R=eul(m['pre'])@eul(ro);par=s.M.get(m['par'])
            if par is None:return tr,R
            pp,pR=go(par);g=(pp+pR@tr,pR@R);G[m['name']]=g;return g
        for m in s.by.values():G[m['name']]=go(m)
        return G
unit=lambda v:v/(np.linalg.norm(v)+1e-12)
F=np.diag([-1.,1.,-1.])   # Mixamo's +Z to the game's -Z
JOINTS=['pelv','chest','neck','head','sh-1','el-1','wr-1','sh1','el1','wr1','hip-1','knee-1','ank-1','hip1','knee1','ank1']
def limb(a,b,c,fold,prev,hint):
    """The frame of the upper bone (its -Y runs along it, the lower bone folds toward -Z*fold) and the angle at the joint."""
    u,l=unit(b-a),unit(c-b);y=-u;p=l-u*np.dot(l,u);s=np.linalg.norm(p);w=np.clip((s-.10)/.16,0,1);z=unit(-fold*(w*p/(s+1e-9))+(1-w)*(hint-u*np.dot(hint,u)))
    x=unit(np.cross(y,z));z=np.cross(x,y);return np.stack([x,y,z],1),float(np.arccos(np.clip(np.dot(u,l),-1,1)))
def rx(a):c,s=np.cos(a),np.sin(a);return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def solve(cl,t,rest):
    G=cl.pose(t);P={k:F@v[0] for k,v in G.items()};D={k:F@G[k][1]@rest[k][1].T@F for k in G};W={}
    W['pelv']=D['Hips'];W['chest']=D['Spine2'];W['neck']=D['Neck'];W['head']=D['Head'];W['A']={}
    for s,n in ((-1,'Left'),(1,'Right')):
        # what the elbow's fold would be if the arm were straight: carried by the bone itself. In the T the palms face down and forearms fold forward
        R,a=limb(P[n+'Arm'],P[n+'ForeArm'],P[n+'Hand'],1,None,D[n+'Arm']@np.array([0,0,1.]));W['sh%d'%s]=R;fore=R@rx(a)
        # the forearm's own twist, then the hand on it. T-pose hand: fingers out along +-X, palm down; the game's: fingers down, palm in
        H=D[n+'Hand']@np.array([[0,-s,0],[s,0,0],[0,0,1.]]);W['wr%d'%s]=H
        q=fore.T@H;tw=np.arctan2(q[0,2]-q[2,0],q[0,0]+q[2,2]);c,k=np.cos(tw*.5),np.sin(tw*.5);W['el%d'%s]=fore@np.array([[c,0,k],[0,1,0],[-k,0,c]])
        L,b=limb(P[n+'UpLeg'],P[n+'Leg'],P[n+'Foot'],-1,None,D[n+'UpLeg']@np.array([0,0,1.]));W['hip%d'%s]=L;W['knee%d'%s]=L@rx(-b);W['ank%d'%s]=D[n+'Foot']
    return W,P
PAR={'pelv':None,'chest':'pelv','neck':'chest','head':'neck','sh-1':'chest','el-1':'sh-1','wr-1':'el-1','sh1':'chest','el1':'sh1','wr1':'el1','hip-1':'pelv','knee-1':'hip-1','ank-1':'knee-1','hip1':'pelv','knee1':'hip1','ank1':'knee1'}
def quat(R):
    t=np.trace(R)
    if t>0:s=np.sqrt(t+1)*2;q=[(R[2,1]-R[1,2])/s,(R[0,2]-R[2,0])/s,(R[1,0]-R[0,1])/s,s/4]
    else:
        i=int(np.argmax(np.diag(R)));j,k=(i+1)%3,(i+2)%3;s=np.sqrt(1+R[i,i]-R[j,j]-R[k,k])*2;q=[0]*4;q[i]=s/4;q[j]=(R[j,i]+R[i,j])/s;q[k]=(R[k,i]+R[i,k])/s;q[3]=(R[k,j]-R[j,k])/s
    q=np.array(q);return q if q[3]>=0 else -q
if __name__=='__main__' and sys.argv[1]=='scan':
    for f in sorted(glob.glob(HERE+'/*.fbx')):
        try:
            c=Clip(f);rest=c.pose(0,True);n=[]
            for t in np.linspace(0,c.dur,9):
                P={k:v[0] for k,v in c.pose(t).items()};h=P['Head'][1]-min(P['LeftFoot'][1],P['RightFoot'][1]);d=lambda a,b:np.linalg.norm(P[a]-P[b])/h
                n.append((d('LeftHand','RightForeArm')+d('RightHand','LeftForeArm'),(P['LeftHand'][1]-P['Hips'][1])/h,(P['RightHand'][1]-P['Hips'][1])/h,(P['Hips'][1]-min(P['LeftFoot'][1],P['RightFoot'][1]))/h,np.linalg.norm((c.pose(t)['Hips'][0]-c.pose(0)['Hips'][0])[[0,2]])/h))
            n=np.array(n);print(f"{os.path.basename(f)[:46]:46s} {c.dur:5.1f}s fold {n[:,0].min():.2f} L {n[:,1].min():+.2f}..{n[:,1].max():+.2f} R {n[:,2].min():+.2f}..{n[:,2].max():+.2f} hips {n[:,3].min():.2f} move {n[:,4].max():.2f}")
        except Exception as e:print(os.path.basename(f),'?',repr(e)[:80])
# name in the game: file (the names of the files do not say what is in them; these were chosen by eye), from, to in seconds
CLIPS={'stand':('Catwalk Idle 02__3a4aebbf',0,6.3),'ease':('Dwarf Idle__7e4af6f5',0,6.7),'talk':('Excited__5161b3cb',0,6.6),'explain':('Cards__4f1a1431',0,9),'argue':('Standing Arguing__6d3fcaaf',0,20.8),
 'fire':('Firing Rifle__35cdec3a',0,1.2),'kneel':('Pull Plant__40fb0ccd',0,.4),'rise':('Snatch__56654b8f',0,1.2),'sway':('Drunk Idle Variation__aad210e0',0,4),'point':('Dismissing Gesture__bcdc2f18',0,2.2)}
RATE=15
if __name__=='__main__' and sys.argv[1]=='bake':
    out={}
    for name,(f,a,b) in CLIPS.items():
        c=Clip(glob.glob(HERE+'/'+glob.escape(f)+'*')[0]);b=min(b,c.dur-1/60);rest=c.pose(0,True);n=max(2,int(round((b-a)*RATE))+1);rows=[];prev={}
        leg=np.linalg.norm(rest['LeftUpLeg'][0]-rest['LeftLeg'][0])+np.linalg.norm(rest['LeftLeg'][0]-rest['LeftFoot'][0]);hips=[]
        for k in range(n):
            W,P=solve(c,a+(b-a)*k/(n-1),rest);hips.append(P['Hips'][[0,2]]/leg);row=[]
            for j in JOINTS:
                q=quat(W[j] if PAR[j] is None else W[PAR[j]].T@W[j]);
                row+=[int(round(v*32767)) for v in q[:3]]
            rows.append(row)
        hips=np.array(hips)-np.mean(hips,0);data=np.array([r+[int(round(v*8000)) for v in h] for r,h in zip(rows,hips)],'<i2')
        out[name]=[n,round((b-a),3),base64.b64encode(data.tobytes()).decode()]
    open(sys.argv[2],'w').write('const MOCAP_DATA='+json.dumps(out,separators=(',',':'))+';\n');print({k:v[:2] for k,v in out.items()},os.path.getsize(sys.argv[2]))
