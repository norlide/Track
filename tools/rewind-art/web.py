"""Rendus propres à Track web : décors en paysage, objet à gauche, et disque du mois.
usage : blender -b --factory-startup -P web.py -- bar|kettle|wall|plate <échantillons>"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from lib import *
which=sys.argv[sys.argv.index('--')+1]; q=int(sys.argv[sys.argv.index('--')+2])

def room(wall_y,floor_z,wall='#1b1d21'):
    fl=mat('floor','#08090b',.36,0,.4,22,wear=.12); wl=mat('wall',wall,.75,0,.5,7,wear=.15)
    if floor_z is not None:
        bpy.ops.mesh.primitive_plane_add(size=60,location=(0,0,floor_z)); bpy.context.object.data.materials.append(fl)
    bpy.ops.mesh.primitive_plane_add(size=60,location=(0,wall_y,0),rotation=(math.radians(90),0,0)); bpy.context.object.data.materials.append(wl)
def wash(x,wy,z,p,color,size=1.6,d=2.2):
    o=area((x,wy-d,z),(x,wy,z),size,p,color); o.visible_glossy=False; o.visible_camera=False
def pcam(d,target,h,dirv=(0,-1,.06)):
    v=Vector(dirv).normalized()*d; t=Vector(target); return cam(tuple(t+v),target,36*d/h)
W,H=1296,2064
if which=='bar':     # bout de barre chargé, disque or devant
    reset(2160,1350,q,alpha=False); room(4.2,-1.)
    gold=mat('gold','#f0ac00',.34,0,.3,240,coat=.45,wear=.14); blk=mat('rub','#141518',.6,0,.35,200,wear=.12); st=mat('steel','#c9ced6',.2,1,.03,30,wear=.1,aniso=.4); dk=mat('dst','#d5dae2',.16,1,.04,90)
    plate(gold,0,loc=(0,0,0),hole=.13)
    for i,(m,r) in enumerate([(gold,1.),(blk,1.),(blk,1.),(blk,.8)]): plate(m,0,r=r,t=.2,loc=(0,.2+i*.215,0),hole=.13)
    lathe('ring',[(.12,-.095),(.27,-.095),(.29,-.08),(.29,-.03),(.12,-.03),(.12,-.095)],st)
    # manchon, embout et collier de serrage
    lathe('sleeve',[(0,-.62),(.085,-.62),(.105,-.6),(.112,-.585),(.112,2.2),(0,2.2)],st)
    lathe('cap',[(0,-.628),(.05,-.628),(.056,-.622),(.056,-.6),(0,-.6)],dk)
    lathe('collar',[(.112,-.34),(.2,-.34),(.215,-.325),(.215,-.13),(.2,-.115),(.112,-.115),(.112,-.34)],dk)
    lathe('bar',[(0,.9),(.055,.9),(.055,9),(0,9)],st)
    lathe('flange',[(.05,.95),(.19,.95),(.19,1.08),(.05,1.08),(.05,.95)],st)
    area((-3.4,-2.2,3.),(0,0,0),1.3,300,'#fff1d8'); area((3.2,-2.4,.4),(0,0,0),.5,90,'#ffd9a0',3.4); area((-.6,-3.5,3.6),(0,0,0),.6,70,'#ffffff',2); area((-1.2,2.8,2.4),(0,.3,0),1.6,260,'#ffcf70'); area((0,-4,-3),(0,0,0),3,28,'#8fa8ff')
    C=pcam(6.6,(.02,.1,-.1),3.5,(-3.1,-5.6,.95)); C.data.lens/=1.6; C.data.shift_x=.2; wash(2.6,4.2,1.7,260,'#ffb020')
    print('QUAD',project([(-1,-.05,1),(1,-.05,1),(1,-.05,-1),(-1,-.05,-1)]))
    render('bar-wide')
if which=='kettle':
    reset(2000,1250,q,alpha=False); room(3.4,-.825)
    iron=mat('ki','#202227',.5,.35,.5,140,coat=.12,wear=.14); band=mat('band','#8b3dff',.35,0,.1,200,coat=.4); st=mat('steel','#c9ced6',.22,1,.05,60)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=160,ring_count=96,radius=1); o=bpy.context.object
    for v in o.data.vertices:
        if v.co.z<-.8: v.co.z=-.8+(v.co.z+.8)*.12
        # deux faces plates, comme une vraie fonte de compétition
        if abs(v.co.y)>.8: v.co.y=math.copysign(.8+(abs(v.co.y)-.8)*.22,v.co.y)
    o.data.materials.append(iron); bpy.ops.object.shade_smooth()
    def tube(pts,rads,m):
        c=bpy.data.curves.new('h','CURVE'); c.dimensions='3D'; c.bevel_depth=1; c.bevel_resolution=12; c.resolution_u=24; c.use_fill_caps=True
        s=c.splines.new('NURBS'); s.points.add(len(pts)-1); s.use_endpoint_u=True; s.order_u=4
        for p,co,r in zip(s.points,pts,rads): p.co=(*co,1); p.radius=r
        ob=bpy.data.objects.new('h',c); bpy.context.collection.objects.link(ob); c.materials.append(m); return ob
    tube([(-.42,0,.72),(-.56,0,.98),(-.74,0,1.3),(-.72,0,1.72),(-.36,0,1.93),(0,0,1.95),(.36,0,1.93),(.72,0,1.72),(.74,0,1.3),(.56,0,.98),(.42,0,.72)],[.27,.2,.165,.16,.16,.16,.16,.16,.165,.2,.27],iron)
    for sx in (-1,1): tube([(sx*.575,0,1.0),(sx*.6,0,1.05),(sx*.63,0,1.1),(sx*.66,0,1.15)],[.212,.207,.2,.194],band)
    area((-3,-3.4,3.6),(0,0,.3),2.4,430,'#efe6ff'); area((3.3,.6,1.6),(0,0,.4),1.,190,'#a45cff',3).data.spread=math.radians(60); area((-2.6,1.6,3.6),(0,0,.8),1.6,240,'#c9a0ff').data.spread=math.radians(50); area((0,-4,-2.4),(0,0,0),3,30,'#8fa8ff')
    C=pcam(9,(0,0,.55),4.1,(0,-1,.1)); C.data.lens/=1.6; C.data.shift_x=.2; wash(-1.1,3.4,2.1,190,'#7a35ff')
    print('FACE',project([(0,-.84,0),(.6,-.84,0),(0,0,-.83)]))
    render('kettlebell-wide')
if which=='wall':
    reset(2000,1250,q,alpha=False); room(.5,None)
    # panneau d'acier perforé : le mur de rangement d'une salle
    import bmesh
    me=bpy.data.meshes.new('p'); bm=bmesh.new(); st=.2; n=16; hr=.036
    for ix in range(-24,24):
        for iz in range(-16,16):
            cx,cz=(ix+.5)*st,(iz+.5)*st
            sq=[]
            for k in range(n):
                a=2*math.pi*k/n; u,v=math.cos(a),math.sin(a); f=st/2/max(abs(u),abs(v)); sq.append((bm.verts.new((cx+u*f,0,cz+v*f)),bm.verts.new((cx+u*hr,0,cz+v*hr)),bm.verts.new((cx+u*hr,.03,cz+v*hr))))
            for k in range(n):
                A,B=sq[k],sq[(k+1)%n]; bm.faces.new((A[0],B[0],B[1],A[1])); bm.faces.new((A[1],B[1],B[2],A[2]))
    bm.to_mesh(me); o=bpy.data.objects.new('p',me); bpy.context.collection.objects.link(o); me.materials.append(mat('pan','#24282a',.42,.6,.18,40,wear=.14))
    area((4.2,-2,2.6),(1.8,0,.4),1.4,420,'#12e48a',2); area((-3.6,-2.6,3.2),(-1.2,0,1),1.6,120,'#eafff5'); area((-3.4,-1.4,-2.8),(-1,0,-1.6),1.,60,'#12e48a',2)
    C=pcam(9,(0,0,0),5.2,(0,-1,0)); C.data.lens/=1.6; render('pegboard-wide')
if which=='plate':  # disque du mois, en fonte
    reset(1000,1000,q)
    iron=mat('i','#5b5f69',.42,.75,.4,80,wear=.12); st=mat('steel','#c9ced6',.2,1,.03,30)
    plate(iron,0,hole=.13); lathe('ring',[(.12,-.09),(.2,-.09),(.215,-.075),(.215,-.03),(.12,-.03),(.12,-.09)],st)
    area((-2.6,-2.6,3.2),(0,0,0),1.6,430,'#f4f7ff'); area((3,-1,-.6),(0,0,0),1,130,'#7fb4ff',3); area((0,-4,-3),(0,0,0),3,40,'#9fb4ff')
    cam((0,-9,0),(0,0,0),ortho=2.1); render('plate')
