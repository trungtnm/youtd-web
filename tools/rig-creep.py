# Rigs one TRELLIS creep and keys its clips, headless in Blender:
#   blender -b -P tools/rig-creep.py -- <in.glb> <out.glb> <rig> <tris> [yaw_deg|auto] [preview_dir|-] [slot]
# rig: humanoid | dino | quad | wing | insect | ghost | skull
# The model is normalised (feet at z = 0, centred, facing -Y, which glTF exports as +Z),
# joints are found from cross-sections of the mesh (the concept poses are drawn for
# this: limbs apart from the body), weights come from bone heat on a voxel-remeshed
# proxy and are transferred to the real mesh, and the clips are keyed procedurally.
import bpy, bmesh, sys, math, json, os
import numpy as np
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, DST, RIG, TRIS = argv[0], argv[1], argv[2], int(argv[3])
# yaw_deg: 'auto' lets the humanoid facing check decide; a number is the reviewed
# turn and skips the check.
AUTO_FACE = len(argv) <= 4 or argv[4] == 'auto'
YAW = 0.0 if AUTO_FACE else float(argv[4])
PREVIEW = argv[5] if len(argv) > 5 and argv[5] != '-' else None
# Size category: sets the clip tempo (small swarm creeps scurry, bosses stomp).
SLOT = argv[6] if len(argv) > 6 else 'normal'
TEMPO = {'mass': 0.75, 'normal': 1.0, 'champion': 1.15, 'air': 1.0, 'boss': 1.4}[SLOT]
FPS = 30
report = {'rig': RIG}

# ------------------------------------------------------------------ load + normalise
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in bpy.context.scene.objects: o.select_set(o in meshes)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
# Drop the importer's empties so the mesh is a root object.
mw = body.matrix_world.copy(); body.parent = None; body.matrix_world = mw
for o in list(bpy.context.scene.objects):
    if o is not body: bpy.data.objects.remove(o, do_unlink=True)
body.rotation_mode = 'XYZ'
body.rotation_euler.rotate_axis('Z', math.radians(YAW))
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

def verts():
    return np.array([v.co[:] for v in body.data.vertices])

# Clean up and thin to the triangle budget before binding.
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
if tris > TRIS:
    d = body.modifiers.new('dec', 'DECIMATE'); d.ratio = TRIS / tris
    bpy.ops.object.modifier_apply(modifier='dec')
report['tris'] = sum(len(p.vertices) - 2 for p in body.data.polygons)

V = verts()
# Side-view rigs (quad, dino) lie along their longest horizontal axis; turn that to Y
# and put the head (the end with the higher top) at -Y.
if RIG in ('quad', 'dino'):
    ex = np.ptp(V[:, 0]); ey = np.ptp(V[:, 1])
    if ex > ey:
        body.rotation_euler = (0, 0, math.pi / 2); bpy.ops.object.transform_apply(rotation=True); V = verts()
    y0, y1 = V[:, 1].min(), V[:, 1].max(); L = y1 - y0
    front = V[V[:, 1] < y0 + 0.25 * L]; back = V[V[:, 1] > y1 - 0.25 * L]
    if back[:, 2].max() > front[:, 2].max():
        body.rotation_euler = (0, 0, math.pi); bpy.ops.object.transform_apply(rotation=True); V = verts()
# Scale to 2 units tall, feet on z = 0, centred.
H0 = np.ptp(V[:, 2]); k = 2.0 / H0
c = np.array([(V[:, 0].min() + V[:, 0].max()) / 2, (V[:, 1].min() + V[:, 1].max()) / 2, V[:, 2].min()])
for v in body.data.vertices: v.co = Vector(((np.array(v.co[:]) - c) * k).tolist())
body.data.update()
V = verts(); H = 2.0
# TRELLIS does not always face a front-view concept the same way. A standing
# humanoid's toes reach further in front of the shin than the heel does behind it.
if RIG == 'humanoid' and AUTO_FACE:
    feet = V[V[:, 2] < 0.05 * H]; shins = V[(V[:, 2] > 0.12 * H) & (V[:, 2] < 0.3 * H)]
    sy = shins[:, 1].mean() if len(shins) else 0
    if len(feet) and (feet[:, 1].max() - sy) > (sy - feet[:, 1].min()):
        for v in body.data.vertices: v.co.x, v.co.y = -v.co.x, -v.co.y
        body.data.update(); V = verts(); report['turned'] = True
# Centre humanoids on the body, not the bounding box: a shield or weapon held out to
# one side shifts the box, and the leg-gap and arm-gap tests look at x = 0.
if RIG in ('humanoid', 'ghost'):
    band = V[(V[:, 2] > 0.3 * H) & (V[:, 2] < 0.8 * H)]
    if len(band):
        dx = float(np.median(band[:, 0]))
        for v in body.data.vertices: v.co.x -= dx
        body.data.update(); V = verts(); report['recentre'] = round(dx, 3)
W = np.ptp(V[:, 0]); D = np.ptp(V[:, 1])

# ------------------------------------------------------------------ landmark helpers
def runs(xs, lo, hi, n=64, fill=1):
    """Occupied x-intervals of a slice: [(a, b), ...] from a histogram of n bins."""
    if len(xs) == 0: return []
    h, edges = np.histogram(xs, bins=n, range=(lo, hi))
    occ = h > 0
    out, start = [], None
    for i, o in enumerate(occ):
        if o and start is None: start = i
        if not o and start is not None:
            # bridge single-bin holes (noise), unless fill == 0
            if fill and i + 1 < n and occ[i + 1]: continue
            out.append((edges[start], edges[i])); start = None
    if start is not None: out.append((edges[start], edges[n]))
    return out

def slab(z0, z1, P=None):
    P = V if P is None else P
    return P[(P[:, 2] >= z0) & (P[:, 2] < z1)]

def cy(P, default=0.0):
    return float(P[:, 1].mean()) if len(P) else default

J = {}  # joint name -> Vector

def humanoid():
    xlo, xhi = V[:, 0].min(), V[:, 0].max()
    nz = 80; dz = H / nz
    # Crotch: top of the run of slices from the feet up whose centre is empty.
    crotch = None
    for i in range(int(nz * 0.6)):
        S = slab(i * dz, (i + 1) * dz)
        r = runs(S[:, 0], xlo, xhi)
        split = len(r) >= 2 and any(a > -0.02 * W for a, b in r) and any(b < 0.02 * W for a, b in r) and not any(a < 0 < b for a, b in r)
        if split: crotch = (i + 1) * dz
        elif crotch is not None and i * dz > crotch + 2 * dz: break
    if crotch is None or crotch < 0.12 * H: crotch = 0.38 * H; report['crotch'] = 'fallback'
    # Armpit: top of the first band above the crotch whose slices split into three or
    # more runs (arm, torso, arm). Only the first band counts: ears, horns and helmet
    # rims split the head's slices too. Gaps of two slices are bridged (wrists, noise).
    armpit, torso_half, gap = None, None, 0
    for i in range(int(crotch / dz), int(nz * 0.92)):
        S = slab(i * dz, (i + 1) * dz)
        r = runs(S[:, 0], xlo, xhi)
        mid = [ab for ab in r if ab[0] <= 0.05 * W and ab[1] >= -0.05 * W]
        if len(r) >= 3 and mid:
            armpit = (i + 1) * dz; torso_half = max(abs(mid[0][0]), abs(mid[0][1])); gap = 0
        elif armpit is not None:
            gap += 1
            if gap > 2: break
    # Neck: narrowest slice in the upper body, below the top 8 %.
    best, neck_z = 1e9, 0.8 * H
    for i in range(int((crotch + 0.35 * (H - crotch)) / dz), int(nz * 0.92)):
        S = slab(i * dz, (i + 1) * dz)
        if len(S) < 3: continue
        w = np.ptp(S[:, 0])
        if w < best: best, neck_z = w, i * dz
    neck_z = min(neck_z, 0.93 * H)
    # A band found up at the neck is the head (ears, horns), not the arms: use
    # proportions, with the torso measured at the waist, where A-posed arms are apart.
    if armpit is None or armpit > neck_z - 0.06 * H:
        armpit = crotch + 0.7 * (neck_z - crotch); report['armpit'] = 'proportional'
        S = slab(crotch + 0.3 * (armpit - crotch), crotch + 0.4 * (armpit - crotch))
        r = runs(S[:, 0], xlo, xhi)
        mid = [ab for ab in r if ab[0] <= 0.05 * W and ab[1] >= -0.05 * W]
        torso_half = max(abs(mid[0][0]), abs(mid[0][1])) if mid else 0.25 * W
    shoulder_z = min(armpit + 0.05 * H, neck_z - 0.02 * H)
    # Legs: centres of the two runs halfway down the legs.
    S = slab(crotch * 0.45, crotch * 0.55)
    legL = S[S[:, 0] > 0]; legR = S[S[:, 0] < 0]
    lx = float(np.median(legL[:, 0])) if len(legL) else 0.15 * W
    rx = float(np.median(legR[:, 0])) if len(legR) else -0.15 * W
    hip_z = crotch + 0.06 * H
    yb = cy(slab(hip_z - 0.05, hip_z + 0.05))
    J['root'] = Vector((0, yb, hip_z))
    J['spine'] = Vector((0, yb, hip_z + 0.35 * (shoulder_z - hip_z)))
    J['chest'] = Vector((0, cy(slab(armpit - 0.05, armpit + 0.05), yb), hip_z + 0.7 * (shoulder_z - hip_z)))
    J['neck'] = Vector((0, cy(slab(neck_z - 0.04, neck_z + 0.04), yb), neck_z))
    J['head_end'] = Vector((0, J['neck'].y, H))
    for side, x in (('L', lx), ('R', rx)):
        leg = V[(np.sign(V[:, 0]) == np.sign(x)) & (V[:, 2] < crotch)]
        foot = leg[leg[:, 2] < 0.06 * H]
        fy = float(np.median(foot[:, 1])) if len(foot) else yb
        toe = float(foot[:, 1].min()) if len(foot) else fy - 0.1
        J['thigh.' + side] = Vector((x * 0.9, yb, hip_z - 0.02 * H))
        J['shin.' + side] = Vector((x, (yb + fy) / 2 - 0.02, crotch * 0.5))
        J['foot.' + side] = Vector((x, fy + 0.02, 0.06 * H))
        J['toe.' + side] = Vector((x, toe, 0.02 * H))
        # Arm: the arm vertices are outside the torso above the crotch; the hand is
        # the arm vertex farthest from the shoulder.
        sx = math.copysign(torso_half * 0.85, x)
        sh = Vector((sx, J['chest'].y, shoulder_z))
        arm = V[(V[:, 0] * np.sign(x) > torso_half * 1.05) & (V[:, 2] > crotch * 0.6) & (V[:, 2] < shoulder_z + 0.05 * H)]
        if len(arm) > 10:
            d = np.linalg.norm(arm - np.array(sh[:]), axis=1)
            far = arm[d > np.percentile(d, 92)]
            hand = Vector(far.mean(axis=0).tolist())
        else:
            hand = sh + Vector((math.copysign(0.25, x), 0, -0.6)); report['arm.' + side] = 'fallback'
        J['upperarm.' + side] = sh
        J['forearm.' + side] = sh.lerp(hand, 0.5) + Vector((0, 0.02, 0))
        J['hand.' + side] = sh.lerp(hand, 0.88)
        J['hand_end.' + side] = hand
    report['landmarks'] = {'crotch': crotch, 'armpit': armpit, 'neck': neck_z, 'torso_half': torso_half}

def legged(n_front):
    """Quadrupeds (n_front = 2) and two-legged dinos (n_front = 0), facing -Y."""
    y0, y1 = V[:, 1].min(), V[:, 1].max(); L = y1 - y0
    mid = V[np.abs(V[:, 0]) < 0.15 * W]
    # Belly: lowest body point in the middle third along the body.
    core = mid[(mid[:, 1] > y0 + 0.35 * L) & (mid[:, 1] < y0 + 0.65 * L)]
    belly = float(core[:, 2].min()) if len(core) else 0.45 * H
    belly = min(max(belly, 0.2 * H), 0.7 * H)
    low = V[V[:, 2] < belly * 0.8]
    groups = {}
    if n_front:
        ymid = float(np.median(low[:, 1]))
        for name, sel in (('fl.L', (low[:, 1] < ymid) & (low[:, 0] > 0)), ('fl.R', (low[:, 1] < ymid) & (low[:, 0] < 0)),
                          ('bl.L', (low[:, 1] >= ymid) & (low[:, 0] > 0)), ('bl.R', (low[:, 1] >= ymid) & (low[:, 0] < 0))):
            groups[name] = low[sel]
    else:
        groups = {'bl.L': low[low[:, 0] > 0], 'bl.R': low[low[:, 0] < 0]}
    for name, P in groups.items():
        cx_ = float(np.median(P[:, 0])) if len(P) else (0.2 if name.endswith('L') else -0.2)
        cy_ = float(np.median(P[:, 1])) if len(P) else 0.0
        top = belly + 0.12 * H
        J['leg.' + name] = Vector((cx_, cy_, top))
        J['knee.' + name] = Vector((cx_, cy_ + (0.04 if name.startswith('f') else -0.04), belly * 0.5))
        J['foot.' + name] = Vector((cx_, cy_, 0.05 * H))
        J['toe.' + name] = Vector((cx_, cy_ - 0.08, 0.0))
    hip_y = float(np.mean([J['leg.' + k].y for k in groups if k.startswith('b')]))
    sh_y = float(np.mean([J['leg.' + k].y for k in groups if k.startswith('f')])) if n_front else hip_y - 0.25 * L
    spine_z = belly + 0.35 * (H - belly) if n_front else belly + 0.3 * (H - belly)
    J['root'] = Vector((0, hip_y, spine_z))
    J['spine'] = Vector((0, (hip_y + sh_y) / 2, spine_z))
    J['chest'] = Vector((0, sh_y, spine_z + (0 if n_front else 0.15 * (H - belly))))
    head = V[V[:, 1] < y0 + 0.18 * L]
    hz = float(np.median(head[:, 2])) if len(head) else spine_z
    J['neck'] = Vector((0, sh_y - 0.4 * (sh_y - y0), (spine_z + hz) / 2 + 0.05))
    J['head'] = Vector((0, y0 + 0.16 * L, hz))
    J['head_end'] = Vector((0, y0, hz))
    tail = V[V[:, 1] > y1 - 0.25 * L]
    tz = float(np.median(tail[:, 2])) if len(tail) else spine_z
    J['tail'] = Vector((0, hip_y + 0.05, spine_z))
    J['tail2'] = Vector((0, (hip_y + y1) / 2, (spine_z + tz) / 2))
    J['tail_end'] = Vector((0, y1, tz))
    if not n_front:
        # Small arms on the chest, pointing forward and down.
        for s, sx in (('L', 0.12 * W), ('R', -0.12 * W)):
            J['upperarm.' + s] = Vector((sx, J['chest'].y - 0.05, J['chest'].z - 0.05))
            J['hand_end.' + s] = J['upperarm.' + s] + Vector((0, -0.2, -0.15))
    report['landmarks'] = {'belly': belly, 'legs': {k: len(v) for k, v in groups.items()}}

def winged(insect):
    xlo, xhi = V[:, 0].min(), V[:, 0].max()
    # Body half-width: the centre run of the slice at the wing roots' height.
    wing_z = float(np.median(V[np.abs(V[:, 0]) > 0.3 * W][:, 2]))
    S = slab(wing_z - 0.15, wing_z + 0.15)
    r = runs(S[:, 0], xlo, xhi)
    mid = [ab for ab in r if ab[0] <= 0 <= ab[1]]
    body_half = max(0.08 * W, min(0.22 * W, max(abs(mid[0][0]), abs(mid[0][1])) if mid else 0.15 * W))
    yb = cy(S)
    J['root'] = Vector((0, yb, wing_z - 0.25 * H))
    J['spine'] = Vector((0, yb, wing_z - 0.05 * H))
    J['chest'] = Vector((0, yb, wing_z + 0.08 * H))
    top = V[V[:, 2] > V[:, 2].max() - 0.25 * H]
    J['neck'] = Vector((0, cy(top, yb), V[:, 2].max() - 0.22 * H))
    J['head_end'] = Vector((0, cy(top, yb), H))
    J['tail'] = Vector((0, yb + 0.05, J['root'].z))
    J['tail_end'] = Vector((0, yb + 0.15, 0.05 * H))
    for s, sg in (('L', 1), ('R', -1)):
        wing = V[V[:, 0] * sg > body_half]
        span = float(np.abs(wing[:, 0]).max()) if len(wing) else 0.5 * W
        wz = float(np.median(wing[:, 2])) if len(wing) else wing_z
        J['wing.' + s] = Vector((sg * body_half * 0.8, yb, wz))
        J['wing2.' + s] = Vector((sg * (body_half + 0.45 * (span - body_half)), yb, wz + 0.03))
        J['wing_end.' + s] = Vector((sg * span, yb, wz))
        J['leg.' + s] = Vector((sg * body_half * 0.5, yb, J['root'].z))
        J['leg_end.' + s] = Vector((sg * body_half * 0.6, yb, 0.03 * H))
    report['landmarks'] = {'wing_z': wing_z, 'body_half': body_half}

def ghost():
    humanoid_like = True
    xlo, xhi = V[:, 0].min(), V[:, 0].max()
    S = slab(0.55 * H, 0.75 * H)
    yb = cy(S)
    J['tail_end'] = Vector((0, cy(slab(0, 0.1 * H), yb), 0))
    J['tail2'] = Vector((0, yb, 0.2 * H))
    J['tail'] = Vector((0, yb, 0.4 * H))
    J['root'] = Vector((0, yb, 0.5 * H))
    J['chest'] = Vector((0, yb, 0.68 * H))
    J['neck'] = Vector((0, yb, 0.8 * H))
    J['head_end'] = Vector((0, yb, H))
    for s, sg in (('L', 1), ('R', -1)):
        arm = V[(V[:, 0] * sg > 0.22 * W) & (V[:, 2] > 0.3 * H)]
        sh = Vector((sg * 0.15 * W, yb, 0.75 * H))
        hand = Vector(arm[np.argmax(np.abs(arm[:, 0]))].tolist()) if len(arm) else sh + Vector((sg * 0.4, 0, -0.3))
        J['upperarm.' + s] = sh; J['forearm.' + s] = sh.lerp(hand, 0.5); J['hand_end.' + s] = hand

def skull():
    J['root'] = Vector((0, 0, 0.0)); J['head'] = Vector((0, 0, 0.45 * H)); J['head_end'] = Vector((0, 0, H))

{'humanoid': humanoid, 'quad': lambda: legged(2), 'dino': lambda: legged(0),
 'wing': lambda: winged(False), 'insect': lambda: winged(True), 'ghost': ghost, 'skull': skull}[RIG]()

# ------------------------------------------------------------------ armature
arm_data = bpy.data.armatures.new('Armature')
arm = bpy.data.objects.new('Armature', arm_data)
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
EB = arm_data.edit_bones

def bone(name, head, tail, parent=None, connect=False, deform=True):
    b = EB.new(name); b.head = head; b.tail = tail
    if (b.tail - b.head).length < 1e-3: b.tail = b.head + Vector((0, 0, 0.05))
    if parent: b.parent = EB[parent]; b.use_connect = connect
    b.use_deform = deform
    b.roll = 0
    return b

if RIG == 'humanoid':
    bone('hips', J['root'], J['spine'])
    bone('spine', J['spine'], J['chest'], 'hips', True)
    bone('chest', J['chest'], J['neck'], 'spine', True)
    bone('head', J['neck'], J['head_end'], 'chest', True)
    for s in 'LR':
        bone('thigh.' + s, J['thigh.' + s], J['shin.' + s], 'hips')
        bone('shin.' + s, J['shin.' + s], J['foot.' + s], 'thigh.' + s, True)
        bone('foot.' + s, J['foot.' + s], J['toe.' + s], 'shin.' + s, True)
        bone('upperarm.' + s, J['upperarm.' + s], J['forearm.' + s], 'chest')
        bone('forearm.' + s, J['forearm.' + s], J['hand.' + s], 'upperarm.' + s, True)
        bone('hand.' + s, J['hand.' + s], J['hand_end.' + s], 'forearm.' + s, True)
elif RIG in ('quad', 'dino'):
    bone('hips', J['root'], J['spine'])
    bone('spine', J['spine'], J['chest'], 'hips', True)
    bone('neck', J['chest'], J['neck'], 'spine', True)
    bone('head', J['neck'], J['head_end'], 'neck', True)
    bone('tail', J['tail'], J['tail2'], 'hips')
    bone('tail2', J['tail2'], J['tail_end'], 'tail', True)
    for k in [k[4:] for k in J if k.startswith('leg.')]:
        par = 'spine' if k.startswith('f') else 'hips'
        bone('leg.' + k, J['leg.' + k], J['knee.' + k], par)
        bone('shin.' + k, J['knee.' + k], J['foot.' + k], 'leg.' + k, True)
        bone('foot.' + k, J['foot.' + k], J['toe.' + k], 'shin.' + k, True)
    if RIG == 'dino':
        for s in 'LR': bone('arm.' + s, J['upperarm.' + s], J['hand_end.' + s], 'spine')
elif RIG in ('wing', 'insect'):
    bone('hips', J['root'], J['spine'])
    bone('spine', J['spine'], J['chest'], 'hips', True)
    bone('chest', J['chest'], J['neck'], 'spine', True)
    bone('head', J['neck'], J['head_end'], 'chest', True)
    bone('tail', J['tail'], J['tail_end'], 'hips')
    for s in 'LR':
        bone('wing.' + s, J['wing.' + s], J['wing2.' + s], 'chest')
        bone('wing2.' + s, J['wing2.' + s], J['wing_end.' + s], 'wing.' + s, True)
        bone('leg.' + s, J['leg.' + s], J['leg_end.' + s], 'hips')
elif RIG == 'ghost':
    bone('hips', J['root'], J['chest'])
    bone('chest', J['chest'], J['neck'], 'hips', True)
    bone('head', J['neck'], J['head_end'], 'chest', True)
    bone('tail', J['root'], J['tail'], 'hips')
    bone('tail2', J['tail'], J['tail2'], 'tail', True)
    bone('tail3', J['tail2'], J['tail_end'], 'tail2', True)
    for s in 'LR':
        bone('upperarm.' + s, J['upperarm.' + s], J['forearm.' + s], 'chest')
        bone('forearm.' + s, J['forearm.' + s], J['hand_end.' + s], 'upperarm.' + s, True)
else:
    bone('hips', J['root'], J['head'])
    bone('head', J['head'], J['head_end'], 'hips', True)
bpy.ops.object.mode_set(mode='OBJECT')

# ------------------------------------------------------------------ weights
# Bone heat on a watertight voxel proxy, then transfer to the real mesh by nearest face.
proxy = body.copy(); proxy.data = body.data.copy(); bpy.context.scene.collection.objects.link(proxy)
rm = proxy.modifiers.new('rm', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = H / 90
bpy.context.view_layer.objects.active = proxy
for o in bpy.context.scene.objects: o.select_set(o is proxy)
bpy.ops.object.modifier_apply(modifier='rm')
for o in bpy.context.scene.objects: o.select_set(o in (proxy, arm))
bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
heat_ok = len(proxy.vertex_groups) > 0 and any(len(v.groups) for v in proxy.data.vertices)
report['heat'] = heat_ok
if not heat_ok:
    for o in bpy.context.scene.objects: o.select_set(o in (proxy, arm))
    bpy.ops.object.parent_set(type='ARMATURE_ENVELOPE')
proxy.parent = None
for o in bpy.context.scene.objects: o.select_set(o is body)
bpy.context.view_layer.objects.active = body
dt = body.modifiers.new('dt', 'DATA_TRANSFER')
dt.object = proxy; dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}
dt.vert_mapping = 'POLYINTERP_NEAREST'
dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
bpy.ops.object.datalayout_transfer(modifier='dt')
bpy.ops.object.modifier_apply(modifier='dt')
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
# Vertices left without weight follow the nearest bone's parent chain root.
unw = sum(1 for v in body.data.vertices if not v.groups)
report['unweighted'] = unw
if unw:
    g = body.vertex_groups.get('hips') or body.vertex_groups[0]
    g.add([v.index for v in body.data.vertices if not v.groups], 1.0, 'REPLACE')
bpy.data.objects.remove(proxy, do_unlink=True)
body.parent = arm
mod = body.modifiers.new('Armature', 'ARMATURE'); mod.object = arm

# ------------------------------------------------------------------ clips
PB = arm.pose.bones
REST = {b.name: b.matrix_local.to_3x3() for b in arm_data.bones}

def rot(name, ax, deg):
    """A rotation about a world axis, as the pose bone's local quaternion."""
    if name not in PB: return Quaternion()
    R = Matrix.Rotation(math.radians(deg), 3, ax)
    M = REST[name]
    return (M.inverted() @ R @ M).to_quaternion()

def key_frame(frame, pose):
    """pose: {bone: [(axis, deg), ...] or ('loc', Vector)}"""
    for b in PB:
        b.rotation_mode = 'QUATERNION'
        q = Quaternion()
        loc = Vector()
        for item in pose.get(b.name, []):
            if item[0] == 'loc':
                loc = REST[b.name].inverted() @ item[1]
            else:
                q = rot(b.name, item[0], item[1]) @ q
        b.rotation_quaternion = q; b.location = loc
        b.keyframe_insert('rotation_quaternion', frame=frame)
        b.keyframe_insert('location', frame=frame)

def clip(name, frames, fn, cyclic=True):
    arm.animation_data_create()
    act = bpy.data.actions.new(name)
    arm.animation_data.action = act
    for f in range(frames + 1):
        key_frame(f, fn(f / frames))
    # Linear keys between dense samples; cyclic modifiers are not needed (last = first).
    tr = arm.animation_data.nla_tracks.new(); tr.name = name
    tr.strips.new(name, 0, act)
    arm.animation_data.action = None
    return act

s, cs = math.sin, math.cos
TAU = 2 * math.pi

def walk_humanoid(t):
    p = TAU * t; A = 28; K = 50
    P = {}
    P['hips'] = [('loc', Vector((0, 0, 0.035 * abs(cs(p))))), ('Z', 6 * s(p)), ('X', -4)]
    P['spine'] = [('Z', -4 * s(p))]
    P['chest'] = [('Z', -5 * s(p)), ('X', -2 + 2 * abs(cs(p)))]
    P['head'] = [('Z', 3 * s(p)), ('X', 3 * cs(2 * p))]
    for side, ph in (('L', 0), ('R', math.pi)):
        q = p + ph
        P['thigh.' + side] = [('X', -A * s(q))]
        P['shin.' + side] = [('X', K * max(0, cs(q)) ** 1.5 + 4)]
        P['foot.' + side] = [('X', -12 * max(0, cs(q)) + 6 * s(q))]
        P['upperarm.' + side] = [('X', 22 * s(q)), ('Y', (-1 if side == 'L' else 1) * 6)]
        P['forearm.' + side] = [('X', -12 - 10 * max(0, -s(q)))]
    return P

def attack_humanoid(t):
    # A forward chop with the right arm: wind up (0-0.4), strike (0.4-0.55), recover.
    # Kept within about 70 degrees so the auto-weighted shoulder does not tear.
    if t < 0.4: k = t / 0.4; a = -70 * (1 - (1 - k) ** 2)
    elif t < 0.55: k = (t - 0.4) / 0.15; a = -70 + 95 * k * k
    else: k = (t - 0.55) / 0.45; a = 25 * (1 - k) ** 2
    lean = a / -70
    hit = max(0, a) / 25
    P = {'hips': [('X', -3 * lean + 6 * hit)],
         'chest': [('Z', 10 * lean - 6 * hit), ('X', -5 * lean + 8 * hit)],
         'upperarm.R': [('X', a)], 'forearm.R': [('X', -30 * lean)],
         'upperarm.L': [('X', 10 * lean)], 'thigh.L': [('X', -8)], 'thigh.R': [('X', 6)], 'shin.R': [('X', 10)]}
    return P

def walk_legged(t):
    p = TAU * t; A = 26
    P = {'hips': [('loc', Vector((0, 0, 0.03 * abs(cs(p))))), ('Y', 3 * s(p))],
         'spine': [('X', 2 * cs(2 * p))], 'neck': [('X', 4 * cs(2 * p))], 'head': [('X', -3 * cs(2 * p)), ('Z', 3 * s(p))],
         'tail': [('Z', 12 * s(p))], 'tail2': [('Z', 14 * s(p - 0.8))]}
    phases = {'fl.L': 0, 'bl.R': 0, 'fl.R': math.pi, 'bl.L': math.pi} if RIG == 'quad' else {'bl.L': 0, 'bl.R': math.pi}
    for k, ph in phases.items():
        q = p + ph; front = k.startswith('f')
        P['leg.' + k] = [('X', -A * s(q))]
        P['shin.' + k] = [('X', (-1 if front else 1) * 40 * max(0, cs(q)) ** 1.5)]
        P['foot.' + k] = [('X', (1 if front else -1) * 15 * max(0, cs(q)))]
    if RIG == 'dino':
        P['hips'].append(('Z', 6 * s(p)))
        for sd in 'LR': P['arm.' + sd] = [('X', 10 * s(p * 2))]
    return P

def attack_legged(t):
    if t < 0.4: a = -(t / 0.4) * 1.0
    elif t < 0.55: a = -1 + 2.2 * ((t - 0.4) / 0.15)
    else: a = 1.2 * (1 - (t - 0.55) / 0.45)
    # Rear back, then lunge and bite.
    P = {'hips': [('X', 8 * a)], 'spine': [('X', 6 * a)], 'neck': [('X', 18 * a)], 'head': [('X', -10 * a)],
         'tail': [('X', -10 * a)]}
    if RIG == 'quad':
        for k in ('fl.L', 'fl.R'): P['leg.' + k] = [('X', -25 * max(0, -a) + 10 * max(0, a))]
    return P

def fly(t):
    p = TAU * t
    flap = 38 if RIG == 'wing' else 22
    P = {'hips': [('loc', Vector((0, 0, -0.06 * s(p)))), ('X', 4 * s(p))], 'head': [('X', -4 * s(p))],
         'tail': [('X', 10 * s(p - 1))]}
    for side, sg in (('L', 1), ('R', -1)):
        P['wing.' + side] = [('Y', -sg * flap * s(p))]
        P['wing2.' + side] = [('Y', -sg * flap * 0.7 * s(p - 0.7))]
        P['leg.' + side] = [('X', 8 * s(p - 1.2))]
    return P

def attack_fly(t):
    a = s(math.pi * min(1, t / 0.6)) if t < 0.6 else 0
    P = fly(t * 2 % 1)
    P['hips'] = P['hips'] + [('X', -30 * a)]
    P['head'] = P['head'] + [('X', 20 * a)]
    return P

def float_ghost(t):
    p = TAU * t
    P = {'hips': [('loc', Vector((0, 0, 0.05 * s(p)))), ('Y', 4 * s(p))], 'head': [('Z', 6 * s(p))],
         'tail': [('Y', 10 * s(p - 0.6))], 'tail2': [('Y', 14 * s(p - 1.2))], 'tail3': [('Y', 18 * s(p - 1.8))]}
    for side, sg in (('L', 1), ('R', -1)):
        P['upperarm.' + side] = [('Y', -sg * 12 * s(p + 0.5)), ('X', 8 * s(p))]
        P['forearm.' + side] = [('Y', -sg * 15 * s(p - 0.2))]
    return P

def attack_ghost(t):
    a = s(math.pi * t)
    P = float_ghost(t)
    P['chest'] = [('X', -25 * a)]
    for side, sg in (('L', 1), ('R', -1)): P['upperarm.' + side] = [('X', -70 * a)]
    return P

def float_skull(t):
    p = TAU * t
    return {'hips': [('loc', Vector((0, 0, 0.05 * s(p)))), ('Z', 8 * s(p)), ('X', 5 * s(2 * p))], 'head': [('X', 4 * s(p))]}

def attack_skull(t):
    a = s(math.pi * t)
    return {'hips': [('X', 25 * a), ('loc', Vector((0, -0.25 * a, 0)))]}

CLIPS = {
    'humanoid': [('Walk', 24, walk_humanoid), ('Attack', 20, attack_humanoid)],
    'quad': [('Walk', 20, walk_legged), ('Attack', 18, attack_legged)],
    'dino': [('Walk', 28, walk_legged), ('Attack', 22, attack_legged)],
    'wing': [('Fly', 18, fly), ('Attack', 18, attack_fly)],
    'insect': [('Fly', 6, fly), ('Attack', 18, attack_fly)],
    'ghost': [('Fly', 48, float_ghost), ('Attack', 24, attack_ghost)],
    'skull': [('Fly', 48, float_skull), ('Attack', 20, attack_skull)],
}[RIG]
CLIPS = [(name, max(4, round(frames * TEMPO)), fn) for name, frames, fn in CLIPS]
for name, frames, fn in CLIPS: clip(name, frames, fn)
bpy.context.scene.render.fps = FPS
report['clips'] = [c[0] for c in CLIPS]

# ------------------------------------------------------------------ previews
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x = 320; sc.render.resolution_y = 320
    cam_d = bpy.data.cameras.new('cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = 3.0
    cam = bpy.data.objects.new('cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
    name0 = os.path.splitext(os.path.basename(DST))[0]
    for ci, (cname, frames, fn) in enumerate(CLIPS):
        arm.animation_data.action = bpy.data.actions[cname]
        for view, loc in (('front', (0, -6, 1.6)), ('side', (6, 0, 1.6))):
            cam.location = loc
            cam.rotation_euler = (math.radians(80), 0, 0 if view == 'front' else math.radians(90))
            for fi, f in enumerate((0, frames // 4, frames // 2, 3 * frames // 4)):
                sc.frame_set(f)
                sc.render.filepath = os.path.join(os.path.abspath(PREVIEW), f'{name0}_{cname}_{view}_{fi}.png')
                bpy.ops.render.render(write_still=True)
    arm.animation_data.action = None
    # Bone overlay: a JSON of joints for drawing on the review sheet.
    json.dump({n: list(v) for n, v in J.items()}, open(os.path.join(os.path.abspath(PREVIEW), name0 + '_joints.json'), 'w'))

# ------------------------------------------------------------------ export
for o in bpy.context.scene.objects: o.select_set(o in (arm, body))
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', use_selection=True,
                          export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_force_sampling=True, export_frame_step=1, export_anim_single_armature=True,
                          export_yup=True, export_apply=False)
print('RIG_REPORT ' + json.dumps(report))
