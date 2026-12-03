"""Builds the apartment (from the floor-plan sketch) in Blender and optionally exports apartment.glb.
Run inside Blender's Text Editor, or headless:  python build_apartment.py --export apartment.glb
Plan coordinates are sketch pixels (1 m = 109.5 px). Blender: Z-up, metres."""
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix
S=109.5; OX=595; OZ=457; H=2.67; P=math.pi
def X(px): return (px-OX)/S
def Y(py): return -(py-OZ)/S
def L(p): return p/S
def coll(name):
    c=bpy.data.collections.get(name)
    if not c:
        c=bpy.data.collections.new(name); bpy.context.scene.collection.children.link(c)
    return c
def new_obj(name,data,col):
    o=bpy.data.objects.get(name)
    if o: bpy.data.objects.remove(o,do_unlink=True)
    o=bpy.data.objects.new(name,data); coll(col).objects.link(o); return o
class MB:
    def __init__(s): s.bm=bmesh.new(); s.mats=[]
    def mi(s,m):
        if m not in s.mats: s.mats.append(m)
        return s.mats.index(m)
    def _tag(s,vs,m):
        i=s.mi(m)
        for f in {f for v in vs for f in v.link_faces}: f.material_index=i
    def box(s,cx,cy,z0,w,d,h,m):
        vs=bmesh.ops.create_cube(s.bm,size=1.0)['verts']
        bmesh.ops.scale(s.bm,vec=(w,d,h),verts=vs); bmesh.ops.translate(s.bm,vec=(cx,cy,z0+h/2),verts=vs); s._tag(vs,m)
    def cyl(s,cx,cy,z0,rb,rt,h,m,seg=32,rotx=0):
        vs=bmesh.ops.create_cone(s.bm,cap_ends=True,cap_tris=False,segments=seg,radius1=rb,radius2=rt,depth=h)['verts']
        if rotx: bmesh.ops.rotate(s.bm,cent=(0,0,0),matrix=Matrix.Rotation(rotx,3,'X'),verts=vs)
        bmesh.ops.translate(s.bm,vec=(cx,cy,z0+(0 if rotx else h/2)),verts=vs); s._tag(vs,m)
    def sph(s,cx,cy,cz,r,m,sz=1.0):
        vs=bmesh.ops.create_uvsphere(s.bm,u_segments=24,v_segments=12,radius=r)['verts']
        if sz!=1.0: bmesh.ops.scale(s.bm,vec=(1,1,sz),verts=vs)
        bmesh.ops.translate(s.bm,vec=(cx,cy,cz),verts=vs); s._tag(vs,m)
    # furniture-local coords: x right, y up (bottom), z towards the front
    def B(s,w,h,d,x,y,z,m): s.box(x,-z,y,w,d,h,m)
    def C(s,rt,rb,h,x,y,z,m,seg=32): s.cyl(x,-z,y,rb,rt,h,m,seg)
    def Sp(s,r,x,y,z,m,sz=1.0): s.sph(x,-z,y,r,m,sz)
    def finish(s,name,col,loc=(0,0,0),rot=0.0,bevel=0.0,smooth=False):
        me=bpy.data.meshes.new(name); s.bm.to_mesh(me); s.bm.free()
        for m in s.mats: me.materials.append(bpy.data.materials[m])
        for p in me.polygons: p.use_smooth=smooth
        o=new_obj(name,me,col); o.location=loc; o.rotation_euler=(0,0,rot)
        if bevel>0:
            b=o.modifiers.new('Bevel','BEVEL'); b.width=bevel; b.segments=3; b.limit_method='ANGLE'
        return o

# ---------------- materials ----------------
def pmat(name,col,rough=.5,metal=0.0,**kw):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes=True; nt=m.node_tree; b=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    for k,v in kw.items(): b.inputs[k].default_value=v
    m.diffuse_color=(*col,1); return m,nt,b
def brickmat(name,c1,c2,mortar,w,hgt,msize,offset,rough,bump=.25,grain=.06):
    m,nt,b=pmat(name,c1,rough)
    tc=nt.nodes.new('ShaderNodeTexCoord'); br=nt.nodes.new('ShaderNodeTexBrick')
    br.offset=offset; br.inputs['Scale'].default_value=1.0; br.inputs['Mortar Size'].default_value=msize
    br.inputs['Brick Width'].default_value=w; br.inputs['Row Height'].default_value=hgt; br.inputs['Bias'].default_value=0.0
    br.inputs['Color1'].default_value=(*c1,1); br.inputs['Color2'].default_value=(*c2,1); br.inputs['Mortar'].default_value=(*mortar,1)
    nt.links.new(tc.outputs['Object'],br.inputs['Vector'])
    nz=nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=6.0; nz.inputs['Detail'].default_value=8.0
    mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(0.15,4.0,1.0)
    nt.links.new(tc.outputs['Object'],mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'],nz.inputs['Vector'])
    mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='OVERLAY'; mx.inputs[0].default_value=grain
    nt.links.new(br.outputs['Color'],mx.inputs[6]); nt.links.new(nz.outputs['Color'],mx.inputs[7]); nt.links.new(mx.outputs[2],b.inputs['Base Color'])
    bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.invert=True
    nt.links.new(br.outputs['Fac'],bp.inputs['Height']); nt.links.new(bp.outputs['Normal'],b.inputs['Normal'])
brickmat('MAT_floor_oak',(0.56,0.38,0.20),(0.50,0.33,0.17),(0.18,0.11,0.05),1.4,0.19,0.0025,0.5,0.42,grain=.25)
brickmat('MAT_tile_floor',(0.60,0.585,0.56),(0.58,0.565,0.54),(0.40,0.39,0.37),0.6,0.6,0.003,0.0,0.3,0.15)
brickmat('MAT_tile_bath',(0.30,0.30,0.29),(0.28,0.28,0.27),(0.55,0.55,0.53),0.3,0.3,0.003,0.0,0.3,0.15)
for n,c,r,mt,kw in [('MAT_wall',(0.80,0.79,0.76),.9,0,{}),('MAT_ceiling',(0.84,0.84,0.82),.95,0,{}),('MAT_cabinet',(0.80,0.80,0.79),.35,0,{}),
  ('MAT_stone',(0.22,0.22,0.22),.25,0,{}),('MAT_black',(0.015,0.015,0.015),.45,0,{}),('MAT_steel',(0.75,0.75,0.75),.25,1,{}),
  ('MAT_ceramic',(0.85,0.85,0.85),.08,0,{}),('MAT_mirror',(0.95,0.95,0.95),.02,1,{}),('MAT_glass',(0.9,0.95,1.0),0,0,{'Transmission Weight':1.0,'IOR':1.45}),
  ('MAT_screen',(0.005,0.005,0.006),.08,0,{}),('MAT_oak',(0.50,0.34,0.19),.45,0,{}),('MAT_oak_dark',(0.30,0.19,0.10),.5,0,{}),
  ('MAT_fabric_grey',(0.33,0.33,0.32),.95,0,{}),('MAT_fabric_light',(0.62,0.60,0.56),.95,0,{}),('MAT_fabric_accent',(0.40,0.27,0.17),.9,0,{}),
  ('MAT_linen',(0.78,0.77,0.74),.95,0,{}),('MAT_rug',(0.58,0.55,0.50),1,0,{}),('MAT_plant',(0.07,0.18,0.05),.7,0,{}),('MAT_pot',(0.55,0.53,0.5),.6,0,{}),
  ('MAT_lampshade',(0.85,0.80,0.70),.9,0,{'Emission Color':(1.0,0.85,0.6,1),'Emission Strength':2.0}),('MAT_water',(0.75,0.82,0.85),.05,0,{})]:
    pmat(n,c,r,mt,**kw)

# ---------------- architecture ----------------
walls=MB(); glass=MB(); frames=MB()
def seg(v,x1,y1,x2,y2,a,b,z0,z1):
    xa,xb,ya,yb=(x1,x2,a,b) if v else (a,b,y1,y2)
    walls.box(X((xa+xb)/2),Y((ya+yb)/2),z0,L(xb-xa),L(yb-ya),z1-z0,'MAT_wall')
def wall(x1,y1,x2,y2,ops=()):
    v=(y2-y1)>(x2-x1); cur=y1 if v else x1; end=y2 if v else x2
    for a,b,t in ops:
        if a>cur: seg(v,x1,y1,x2,y2,cur,a,0,H)
        if t=='d': seg(v,x1,y1,x2,y2,a,b,2.1,H)
        else:
            seg(v,x1,y1,x2,y2,a,b,0,0.9); seg(v,x1,y1,x2,y2,a,b,2.15,H)
            ln=L(b-a); cx=X((x1+x2)/2) if v else X((a+b)/2); cy=Y((a+b)/2) if v else Y((y1+y2)/2); f=0.045
            if v:
                glass.box(cx,cy,0.9,0.012,ln,1.25,'MAT_glass')
                frames.box(cx,cy,0.9,0.06,ln,f,'MAT_black'); frames.box(cx,cy,2.15-f,0.06,ln,f,'MAT_black')
                for e in (-1,1): frames.box(cx,cy+e*(ln/2-f/2),0.9,0.06,f,1.25,'MAT_black')
                if ln>0.8: frames.box(cx,cy,0.9,0.06,f*0.8,1.25,'MAT_black')
            else:
                glass.box(cx,cy,0.9,ln,0.012,1.25,'MAT_glass')
                frames.box(cx,cy,0.9,ln,0.06,f,'MAT_black'); frames.box(cx,cy,2.15-f,ln,0.06,f,'MAT_black')
                for e in (-1,1): frames.box(cx+e*(ln/2-f/2),cy,0.9,f,0.06,1.25,'MAT_black')
                if ln>0.8: frames.box(cx,cy,0.9,f*0.8,0.06,1.25,'MAT_black')
        cur=b
    if end>cur: seg(v,x1,y1,x2,y2,cur,end,0,H)
D='d';W='w'
for w in [[225,5,1130,25],[225,25,245,372,[[60,130,W],[260,365,W]]],[60,372,225,387],[60,387,75,615],[222,387,245,615,[[490,585,D]]],
 [75,600,222,615],[105,615,130,860,[[645,760,W]]],[130,835,475,860],[455,705,475,835],[475,705,785,722,[[670,765,D]]],
 [765,722,785,910],[785,895,1050,910],[1030,630,1050,895,[[650,700,W]]],[1030,605,1130,630],
 [1110,25,1130,605,[[60,120,W],[180,240,W],[305,435,W]]],[578,25,590,330],[590,235,750,245,[[670,750,D]]],[750,178,780,245],
 [770,245,780,290],[770,290,1110,300],[770,300,780,385,[[300,385,D]]],[690,380,780,390],[690,390,700,595],[700,585,875,595],
 [870,595,880,605],[870,605,1030,615],[770,595,785,705,[[600,690,D]]]]: wall(*w)
walls.finish('ARCH_walls','APT_Architecture'); glass.finish('ARCH_window_glass','APT_Architecture'); frames.finish('ARCH_window_frames','APT_Architecture')
def floors(name,rects,m):
    mb=MB()
    for x1,y1,x2,y2 in rects: mb.box(X((x1+x2)/2),Y((y1+y2)/2),-0.02,L(x2-x1),L(y2-y1),0.02,m)
    mb.finish(name,'APT_Architecture')
floors('ARCH_floor_wood',[[245,25,590,595],[590,245,770,385],[590,385,690,595],[245,595,455,615],[455,595,770,705],[590,25,1110,235],[780,235,1110,290],
 [690,385,1110,585],[780,300,1110,385],[875,585,1110,605],[670,235,750,245],[770,300,780,385],[222,490,245,585],[670,705,765,722]],'MAT_floor_oak')
floors('ARCH_floor_tile',[[130,615,455,835],[75,387,222,600]],'MAT_tile_floor')
floors('ARCH_floor_bath',[[785,615,1030,895],[785,595,870,615],[770,600,785,690]],'MAT_tile_bath')
mb=MB(); mb.box(X(595),Y(457.5),H,L(1070),L(905),0.05,'MAT_ceiling'); mb.finish('ARCH_ceiling','APT_Architecture')
mb=MB(); mb.box(X(717.5),Y(712.5),0,L(91),0.045,2.08,'MAT_oak_dark'); mb.box(X(755),Y(712.5),1.0,0.12,0.09,0.025,'MAT_black'); mb.finish('ARCH_entrance_door','APT_Architecture')

# ---------------- fixtures ----------------
def fb(mb,x1,y1,x2,y2,z0,h,m): mb.box(X((x1+x2)/2),Y((y1+y2)/2),z0,L(x2-x1),L(y2-y1),h,m)
def fc(mb,rb,rt,h,px,py,z0,m,rotx=0,seg=32): mb.cyl(X(px),Y(py),z0,rb,rt,h,m,seg,rotx)
k=MB()
fb(k,130,615,185,780,0.1,0.76,'MAT_cabinet'); fb(k,130,780,372,835,0.1,0.76,'MAT_cabinet')
fb(k,134,615,183,780,0,0.1,'MAT_black'); fb(k,134,782,372,833,0,0.1,'MAT_black')
fb(k,130,615,188,780,0.86,0.04,'MAT_stone'); fb(k,130,777,372,835,0.86,0.04,'MAT_stone')
for py in [655,700,745]: fb(k,184,py-0.4,185.5,py+0.4,0.12,0.72,'MAT_black')
for px in [215,255,300,340]: fb(k,px-0.4,778.5,px+0.4,780,0.12,0.72,'MAT_black')
fb(k,137,680,178,732,0.885,0.016,'MAT_steel'); fc(k,0.015,0.015,0.3,136,706,0.9,'MAT_black'); k.box(X(136)+0.08,Y(706),1.17,0.18,0.025,0.025,'MAT_black')
fb(k,232,788,305,832,0.9,0.006,'MAT_screen')
for x,y in [(250,798),(287,798),(250,822),(287,822)]: fc(k,0.075,0.075,0.002,x,y,0.906,'MAT_stone',seg=40)
fb(k,372,760,452,835,0,2.0,'MAT_cabinet'); fb(k,374,758,376,760,0.95,0.7,'MAT_black')
fb(k,130,805,372,835,1.5,0.75,'MAT_cabinet'); fb(k,130,808,372,835,1.49,0.012,'MAT_black'); fb(k,232,777,305,779,0.2,0.6,'MAT_screen')
k.finish('FIX_kitchen','APT_Fixtures',bevel=0.004)
l=MB()
for x in (80,150):
    fb(l,x,388,x+66,445,0,0.86,'MAT_cabinet'); fc(l,0.17,0.17,0.02,x+33,446,0.5,'MAT_glass',rotx=P/2); fc(l,0.19,0.19,0.012,x+33,445.5,0.5,'MAT_black',rotx=P/2)
l.finish('FIX_laundry','APT_Fixtures',bevel=0.01)
b=MB()
fb(b,868,617,1030,668,0.25,0.55,'MAT_oak'); fb(b,868,617,1030,668,0.8,0.035,'MAT_ceramic')
fc(b,0.18,0.2,0.06,950,642,0.835,'MAT_ceramic'); fc(b,0.012,0.012,0.22,950,622,0.835,'MAT_black'); fb(b,890,615,1010,617,1.05,0.85,'MAT_mirror')
fc(b,0.17,0.19,0.4,988,748,0,'MAT_ceramic'); fc(b,0.2,0.2,0.03,988,748,0.4,'MAT_ceramic'); fb(b,1010,722,1030,775,0.35,0.45,'MAT_ceramic')
fb(b,850,795,1030,878,0,0.55,'MAT_ceramic'); fb(b,860,805,1020,868,0.551,0.003,'MAT_water'); fb(b,850,793,852,878,0.55,1.4,'MAT_glass')
b.finish('FIX_bathroom','APT_Fixtures',bevel=0.008)

# ---------------- furniture (each piece is one movable object) ----------------
def sofa(m,w,d,f):
    arm=min(.18,w*.15)
    m.B(w,.3,d,0,.1,0,f); m.B(w,.45,.2,0,.4,-d/2+.1,f)
    for s in(-1,1): m.B(arm,.52,d,s*(w/2-arm/2),.1,0,f)
    n=3 if w>1.9 else 2 if w>1.3 else 1; cw=(w-2*arm)/n
    for i in range(n):
        x=-w/2+arm+cw*(i+.5); m.B(cw-.02,.13,d-.24,x,.4,.1,f); m.B(cw-.04,.38,.15,x,.53,-d/2+.27,f)
    for sx in(-1,1):
        for sz in(-1,1): m.C(.02,.015,.1,sx*(w/2-.07),0,sz*(d/2-.07),'MAT_black',12)
def table(m,w,d,h,top='MAT_oak',leg='MAT_black'):
    m.B(w,.03,d,0,h-.03,0,top)
    for sx in(-1,1):
        for sz in(-1,1): m.B(.03,h-.03,.03,sx*(w/2-.06),0,sz*(d/2-.06),leg)
def chairq(m,ox,oz,q):
    for (w,h,d,x,y,z,mt) in [(.44,.04,.44,0,.44,0,'MAT_oak'),(.42,.36,.03,0,.52,-.2,'MAT_oak')]+[(.025,.44,.025,sx*.19,0,sz*.19,'MAT_black') for sx in(-1,1) for sz in(-1,1)]:
        a=q*P/2; ca,sa=round(math.cos(a)),round(math.sin(a)); xx=x*ca+z*sa; zz=-x*sa+z*ca
        ww,dd=(d,w) if q%2 else (w,d)
        m.B(ww,h,dd,ox+xx,y,oz+zz,mt)
def dining(m):
    m.C(.5,.5,.035,0,.725,0,'MAT_oak',64); m.C(.06,.06,.725,0,0,0,'MAT_black',24); m.C(.25,.28,.02,0,0,0,'MAT_black',32)
    for ox,oz,q in [(0,-.68,0),(.68,0,3),(0,.68,2),(-.68,0,1)]: chairq(m,ox,oz,q)
def tvunit(m):
    m.B(2.0,.42,.4,0,.12,0,'MAT_oak'); m.B(1.96,.006,.006,0,.33,.2,'MAT_oak_dark')
    for sx in(-1,1):
        for sz in(-1,1): m.B(.03,.12,.03,sx*.92,0,sz*.14,'MAT_black')
    m.B(1.45,.83,.035,0,1.0,-.18,'MAT_screen')
def plant(m):
    m.C(.2,.15,.42,0,0,0,'MAT_pot',32)
    for (r,x,y,z) in [(.26,0,.78,0),(.2,.15,.62,.06),(.2,-.13,.66,-.07),(.17,.05,.98,-.05)]: m.Sp(r,x,y,z,'MAT_plant',.9)
def wardrobe(m,w,d,h=2.45):
    m.B(w,h,d,0,0,0,'MAT_cabinet'); n=max(1,round(w/.5)); dw=w/n
    for i in range(1,n): m.B(.004,h-.06,.004,-w/2+i*dw,.03,d/2+.001,'MAT_black')
    for i in range(n): m.B(.015,.4,.02,-w/2+dw*(i+(.1 if i%2 else .9)),.9,d/2+.01,'MAT_black')
def bed(m,w,l):
    m.B(w+.06,.28,l,0,.06,0,'MAT_oak'); m.B(w,.2,l-.06,0,.34,.03,'MAT_linen')
    m.B(w+.12,1.0,.08,0,0,-l/2-.04,'MAT_fabric_light'); m.B(w+.06,.07,l*.6,0,.52,l/2-l*.3,'MAT_linen')
    m.B(w+.04,.02,.5,0,.585,l/2-.35,'MAT_fabric_accent')
    n=2 if w>1.2 else 1; pw=(w-.15)/n
    for i in range(n): m.B(pw-.06,.13,.38,-w/2+.075+pw*(i+.5),.54,-l/2+.28,'MAT_linen')
def desk(m):
    table(m,1.4,.5,.74); m.B(.6,.36,.025,0,.88,-.13,'MAT_screen'); m.B(.04,.14,.04,0,.74,-.15,'MAT_black'); m.B(.22,.012,.16,0,.74,-.15,'MAT_black')
def ochair(m):
    m.C(.28,.28,.03,0,.04,0,'MAT_black',5); m.C(.025,.025,.38,0,.07,0,'MAT_steel',16)
    m.B(.48,.08,.46,0,.45,0,'MAT_fabric_grey'); m.B(.46,.52,.06,0,.6,-.22,'MAT_fabric_grey')
def night(m):
    m.B(.45,.42,.4,0,.08,0,'MAT_oak'); m.B(.43,.006,.006,0,.3,.2,'MAT_oak_dark')
    for sx in(-1,1):
        for sz in(-1,1): m.B(.025,.08,.025,sx*.19,0,sz*.16,'MAT_black')
    m.C(.07,.09,.03,0,.5,0,'MAT_black',24); m.C(.01,.01,.25,0,.53,0,'MAT_black',8); m.Sp(.1,0,.86,0,'MAT_lampshade')
def build(name,px,py,r,fn,bevel=.008,smooth=False):
    m=MB(); fn(m); return m.finish(name,'APT_Furniture',loc=(X(px),Y(py),0),rot=r,bevel=bevel,smooth=smooth)
ITEMS=[
 ('FUR_sofa',316,195,P/2,lambda m:sofa(m,2.2,.92,'MAT_fabric_grey'),.025),
 ('FUR_rug_living',450,213,P/2,lambda m:m.B(2.2,.01,1.6,0,0,0,'MAT_rug'),0),
 ('FUR_coffee_table',462,213,P/2,lambda m:(m.C(.42,.42,.03,-.2,.35,0,'MAT_oak',48),m.C(.04,.04,.35,-.2,0,0,'MAT_black',16),m.C(.3,.3,.03,.32,.28,0,'MAT_stone',48),m.C(.035,.035,.28,.32,0,0,'MAT_black',16)),.004),
 ('FUR_armchair',457,400,P,lambda m:sofa(m,.85,.85,'MAT_fabric_accent'),.02),
 ('FUR_tv_unit',560,200,-P/2,tvunit,.008),
 ('FUR_plant',275,352,0,plant,0),
 ('FUR_floor_lamp',282,48,0,lambda m:(m.C(.14,.15,.02,0,0,0,'MAT_black',32),m.C(.01,.01,1.45,0,.02,0,'MAT_black',12),m.C(.16,.22,.3,0,1.4,0,'MAT_lampshade',40)),0),
 ('FUR_dining_set',425,580,0,dining,.003),
 ('FUR_pendant_dining',425,580,0,lambda m:(m.C(.004,.004,.9,0,H-.9,0,'MAT_black',8),m.C(.05,.22,.18,0,H-1.05,0,'MAT_black',48),m.C(.2,.2,.005,0,H-1.052,0,'MAT_lampshade',48)),0),
 ('FUR_wardrobe_bed1',622,130,P/2,lambda m:wardrobe(m,1.9,.6),.008),
 ('FUR_closet_hall',606,287,P/2,lambda m:wardrobe(m,.78,.3),.008),
 ('FUR_bed_bed1',1030,180,P,lambda m:bed(m,1.4,2.0),.02),
 ('FUR_desk',857,262,P,desk,.003),
 ('FUR_office_chair',865,212,0,ochair,.01),
 ('FUR_bed_master',1000,438,-P/2,lambda m:bed(m,1.6,2.0),.02),
 ('FUR_nightstand_L',1088,325,-P/2,night,.004),
 ('FUR_nightstand_R',1088,551,-P/2,night,.004),
 ('FUR_wardrobe_master',737,487,P/2,lambda m:wardrobe(m,1.78,.65),.008),
 ('FUR_rug_master',960,438,-P/2,lambda m:m.B(2.4,.01,1.7,0,0,.25,'MAT_rug'),0),
]
for n,px,py,r,fn,bv in ITEMS: build(n,px,py,r,fn,bv,smooth=(n=='FUR_plant'))

# ---------------- export ----------------
if '--export' in sys.argv:
    out=sys.argv[sys.argv.index('--export')+1]
    for o in list(bpy.data.objects):
        if o.type!='MESH': bpy.data.objects.remove(o,do_unlink=True)
    bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_apply=True,export_yup=True,export_lights=False,export_cameras=False)
    print('exported',out)
