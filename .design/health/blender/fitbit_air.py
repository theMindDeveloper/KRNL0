# Fitbit Air product renders for the KRNL0 Health window draft (v3, modelled from Google's product photos).
# Run: blender -b --factory-startup -P fitbit_air.py -- --band obsidian --view hero --frames 36 --res 800x600 --samples 96 --out <dir>
#
# What the photos show, and what is built here:
#  - the pebble: a pill (straight sides, round ends), 34.9 x 17 x 8.3 mm, matte black
#    with a fine grain on top (Google's mark is left off), a glossy black sensor face
#    underneath with two LEDs and a diagonal row of four small windows;
#  - the carrier: a moulded frame in the band's colour, about 1.8 mm wall, that the pebble
#    clicks into; both faces stay open;
#  - the Performance Loop: a herringbone-woven textile strap in flecked two-tone yarn,
#    threaded through a polished steel loop at one end of the carrier and folded back on
#    itself (matte black on Obsidian, silver on Fog and Lavender, champagne gold on Berry).
# Light and the scanned studio are CC0 from Poly Haven (assets/README.txt). Units: metres.

import bpy, bmesh, math, sys, os, argparse
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, 'assets')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--band', default='obsidian')
ap.add_argument('--view', default='hero')        # hero: the whole band; macro: the pebble close up; head: the pebble whole, its status light towards you
ap.add_argument('--frames', type=int, default=1)
ap.add_argument('--res', default='800x600')
ap.add_argument('--samples', type=int, default=96)
ap.add_argument('--out', default=os.path.join(HERE, 'out'))
ap.add_argument('--start', type=float, default=-32.0)
ap.add_argument('--sweep', type=float, default=360.0)
ap.add_argument('--blend', default='')
args = ap.parse_args(argv)

# yarn dark, yarn fleck, carrier (linear RGB), steel (rgb, roughness)
BANDS = {
    'obsidian': ((0.008, 0.008, 0.009), (0.034, 0.035, 0.038), (0.016, 0.016, 0.018), ((0.03, 0.03, 0.032), 0.3)),
    # KRNL0 edition: Obsidian with a lime stripe woven along both edges and a lime status light
    'krnl0': ((0.008, 0.008, 0.009), (0.034, 0.035, 0.038), (0.016, 0.016, 0.018), ((0.05, 0.05, 0.055), 0.22)),
    'fog': ((0.34, 0.36, 0.38), (0.55, 0.57, 0.6), (0.40, 0.42, 0.44), ((0.93, 0.93, 0.94), 0.08)),
    'berry': ((0.36, 0.014, 0.05), (0.62, 0.11, 0.2), (0.42, 0.02, 0.07), ((0.95, 0.76, 0.52), 0.1)),
    'lavender': ((0.22, 0.18, 0.40), (0.42, 0.38, 0.62), (0.30, 0.25, 0.52), ((0.93, 0.93, 0.94), 0.08)),
}
yarn_dark, yarn_fleck, carrier_rgb, (steel_rgb, steel_rough) = BANDS[args.band]
ACCENT = args.band == 'krnl0'
LIME = (0.58, 0.92, 0.06)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
def link(ob):
    sc.collection.objects.link(ob); return ob
def finish(me):
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.update()
def subsurf(ob, lv=1):
    md = ob.modifiers.new('Sub', 'SUBSURF'); md.levels = lv; md.render_levels = lv

# ── dimensions ───────────────────────────────────────────────────────────────
PL, PW, PT = 0.0349, 0.0170, 0.0083
WALL, FH = 0.0018, 0.0052            # carrier wall and height
BW, BT = 0.0204, 0.0019              # strap width and thickness
RX, RZ = 0.0300, 0.0235              # wrist

def stadium(length, width, n=48):
    """Pill outline (straight sides, round ends), counter-clockwise."""
    r, s = width / 2, (length - width) / 2
    pts = []
    for k in range(n + 1):
        a = -math.pi / 2 + math.pi * k / n; pts.append((s + r * math.cos(a), r * math.sin(a)))
    for k in range(n + 1):
        a = math.pi / 2 + math.pi * k / n; pts.append((-s + r * math.cos(a), r * math.sin(a)))
    return pts

def offset_outline(pts, d):
    out, n = [], len(pts)
    for i, (x, y) in enumerate(pts):
        x0, y0 = pts[i - 1]; x1, y1 = pts[(i + 1) % n]
        tx, ty = x1 - x0, y1 - y0; ln = math.hypot(tx, ty) or 1
        out.append((x + ty / ln * d, y - tx / ln * d))
    return out

def rounded_rect(w, h, r, seg=5):
    r = min(r, w / 2 * 0.999, h / 2 * 0.999); pts = []
    for (cx, cy, a0) in [(w/2 - r, h/2 - r, 0), (-w/2 + r, h/2 - r, 90), (-w/2 + r, -h/2 + r, 180), (w/2 - r, -h/2 + r, 270)]:
        for k in range(seg + 1):
            a = math.radians(a0 + 90 * k / seg); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def sweep_closed2d(name, path, prof, z0):
    """Sweep a profile (a: outward in plane, b: up) around a closed outline in XY."""
    n, m = len(path), len(prof); verts, faces = [], []
    for i, (x, y) in enumerate(path):
        x0, y0 = path[i - 1]; x1, y1 = path[(i + 1) % n]
        tx, ty = x1 - x0, y1 - y0; ln = math.hypot(tx, ty) or 1; nx, ny = ty / ln, -tx / ln
        for (a, b) in prof: verts.append((x + nx * a, y + ny * a, z0 + b))
    for i in range(n):
        for j in range(m):
            a0 = i * m + j; a1 = i * m + (j + 1) % m; b0 = ((i + 1) % n) * m + j; b1 = ((i + 1) % n) * m + (j + 1) % m
            faces.append((a0, b0, b1, a1))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); finish(me)
    return link(bpy.data.objects.new(name, me))

def flat_cap(name, pts, z):
    me = bpy.data.meshes.new(name); me.from_pydata([(x, y, z) for (x, y) in pts], [], [tuple(range(len(pts)))]); me.update()
    for p in me.polygons: p.use_smooth = False
    return link(bpy.data.objects.new(name, me))

# ── materials ────────────────────────────────────────────────────────────────
def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']
def setin(bs, **kw):
    for k, v in kw.items():
        k = k.replace('_', ' ')
        if k in bs.inputs: bs.inputs[k].default_value = v
def plain(name, rgb, rough, **kw):
    m, N, L, bs = mat(name); bs.inputs['Base Color'].default_value = (*rgb, 1); bs.inputs['Roughness'].default_value = rough
    setin(bs, **kw); return m

def herringbone():
    """Woven loop: herringbone ridges, columns of stitches, two-tone flecked yarn."""
    m, N, L, bs = mat('PerformanceLoop')
    def M(op, a, b=None, c=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for k, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: L.new(v, n.inputs[k])
        return n.outputs[0]
    uv = N.new('ShaderNodeTexCoord').outputs['UV']
    sep = N.new('ShaderNodeSeparateXYZ'); L.new(uv, sep.inputs[0])
    u, v = sep.outputs['X'], sep.outputs['Y']
    PU, PV = 0.00105, 0.00118
    col = M('FLOOR', M('DIVIDE', v, PV))
    par = M('FLOORED_MODULO', col, 2.0)
    sgn = M('SUBTRACT', M('MULTIPLY', par, 2.0), 1.0)
    inside = M('SUBTRACT', v, M('MULTIPLY', col, PV))
    diag = M('ADD', u, M('MULTIPLY', M('MULTIPLY', sgn, inside), 0.95))
    row = M('FLOOR', M('DIVIDE', diag, PU))
    s = M('FRACT', M('DIVIDE', diag, PU))
    ridge = M('POWER', M('SINE', M('MULTIPLY', s, math.pi)), 0.7)
    g = M('FRACT', M('DIVIDE', v, PV))
    edge = M('MULTIPLY', M('SMOOTH_MAX', M('MULTIPLY', g, 6.0), 0.0, 0.2) if False else M('MINIMUM', M('MULTIPLY', g, 7.0), 1.0),
             M('MINIMUM', M('MULTIPLY', M('SUBTRACT', 1.0, g), 7.0), 1.0))
    height = M('MULTIPLY', ridge, edge)
    # one colour per stitch: dark yarn, with light flecks
    comb = N.new('ShaderNodeCombineXYZ'); L.new(row, comb.inputs[0]); L.new(col, comb.inputs[1])
    wn = N.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions = '3D'; L.new(comb.outputs[0], wn.inputs['Vector'])
    fleck = M('GREATER_THAN', wn.outputs['Value'], 0.8)
    mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    L.new(fleck, mix.inputs['Factor']); mix.inputs[6].default_value = (*yarn_dark, 1); mix.inputs[7].default_value = (*yarn_fleck, 1)
    shade = M('ADD', 0.55, M('MULTIPLY', height, 0.65))
    yarn = mix.outputs[2]
    if ACCENT:
        edge_band = M('GREATER_THAN', M('ABSOLUTE', v), BW / 2 - 0.0010)
        acc = N.new('ShaderNodeMix'); acc.data_type = 'RGBA'
        L.new(edge_band, acc.inputs['Factor']); L.new(yarn, acc.inputs[6]); acc.inputs[7].default_value = (*LIME, 1)
        yarn = acc.outputs[2]
    sc_ = N.new('ShaderNodeVectorMath'); sc_.operation = 'SCALE'; L.new(yarn, sc_.inputs[0]); L.new(shade, sc_.inputs['Scale'])
    L.new(sc_.outputs['Vector'], bs.inputs['Base Color'])
    bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.9; bump.inputs['Distance'].default_value = 0.00025
    L.new(height, bump.inputs['Height'])
    fine = N.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 4000.0; fine.inputs['Detail'].default_value = 4
    L.new(uv, fine.inputs['Vector'])
    bump2 = N.new('ShaderNodeBump'); bump2.inputs['Strength'].default_value = 0.25; bump2.inputs['Distance'].default_value = 0.00005
    L.new(fine.outputs['Fac'], bump2.inputs['Height']); L.new(bump.outputs['Normal'], bump2.inputs['Normal'])
    L.new(bump2.outputs['Normal'], bs.inputs['Normal'])
    bs.inputs['Roughness'].default_value = 0.78
    setin(bs, Sheen_Weight=0.18, Sheen_Roughness=0.35, Specular_IOR_Level=0.25)
    if 'Sheen Tint' in bs.inputs: bs.inputs['Sheen Tint'].default_value = (*[min(1, c * 1.1) for c in yarn_fleck], 1)
    return m

def grain_plastic(name, rgb, rough):
    m, N, L, bs = mat(name); bs.inputs['Base Color'].default_value = (*rgb, 1); bs.inputs['Roughness'].default_value = rough
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 9000.0; nz.inputs['Detail'].default_value = 2
    tc = N.new('ShaderNodeTexCoord'); L.new(tc.outputs['Object'], nz.inputs['Vector'])
    b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value = 0.12; b.inputs['Distance'].default_value = 0.00004
    L.new(nz.outputs['Fac'], b.inputs['Height']); L.new(b.outputs['Normal'], bs.inputs['Normal'])
    setin(bs, Specular_IOR_Level=0.22)
    return m

strap_m = herringbone()
pebble_m = grain_plastic('PebbleShell', (0.006, 0.006, 0.007), 0.36)
carrier_m = plain('Carrier', carrier_rgb, 0.45, Specular_IOR_Level=0.35)
steel_m = plain('Steel', steel_rgb, steel_rough, Metallic=1.0)
glass_m = plain('SensorFace', (0.004, 0.004, 0.005), 0.04, Coat_Weight=1.0, Coat_Roughness=0.02)
window_m = plain('SensorWindow', (0.03, 0.035, 0.04), 0.08, Coat_Weight=1.0)
led_m = plain('OpticalLED', (0.05, 0.25, 0.1), 0.15, Emission_Color=(0.2, 1.0, 0.35, 1), Emission_Strength=0.6)
status_m = plain('StatusLight', (0.9, 0.95, 1.0), 0.3, Emission_Color=((0.6, 1.0, 0.1, 1) if ACCENT else (1, 1, 1, 1)), Emission_Strength=(5.0 if ACCENT else 2.5))

def brushed_top():
    # concentric brushed finish (radial tangents make circular hairline highlights) with a fine bead-blast grain
    m, N, L, bs = mat('PebbleTop'); bs.inputs['Base Color'].default_value = (0.007, 0.007, 0.008, 1); bs.inputs['Roughness'].default_value = 0.3
    setin(bs, Anisotropic=0.85, Specular_IOR_Level=0.5)
    tg = N.new('ShaderNodeTangent'); tg.direction_type = 'RADIAL'; tg.axis = 'Z'
    if 'Tangent' in bs.inputs: L.new(tg.outputs['Tangent'], bs.inputs['Tangent'])
    tc = N.new('ShaderNodeTexCoord'); nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 12000.0; nz.inputs['Detail'].default_value = 3
    L.new(tc.outputs['Object'], nz.inputs['Vector'])
    ring = N.new('ShaderNodeTexWave'); ring.wave_type = 'RINGS'; ring.inputs['Scale'].default_value = 900.0; ring.inputs['Distortion'].default_value = 0.0
    L.new(tc.outputs['Object'], ring.inputs['Vector'])
    h = N.new('ShaderNodeMath'); h.operation = 'ADD'; L.new(nz.outputs['Fac'], h.inputs[0])
    hm_ = N.new('ShaderNodeMath'); hm_.operation = 'MULTIPLY'; L.new(ring.outputs['Fac'], hm_.inputs[0]); hm_.inputs[1].default_value = 0.35
    L.new(hm_.outputs[0], h.inputs[1])
    b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value = 0.16; b.inputs['Distance'].default_value = 0.00003
    L.new(h.outputs[0], b.inputs['Height']); L.new(b.outputs['Normal'], bs.inputs['Normal'])
    return m
top_m = brushed_top()
gloss_m = plain('PebbleGloss', (0.004, 0.004, 0.005), 0.1, Coat_Weight=0.6, Coat_Roughness=0.05, Specular_IOR_Level=0.55)

root = link(bpy.data.objects.new('FitbitAir', None))

# ── where the carrier sits on the wrist ──────────────────────────────────────
def wrist(th):
    s = math.sin(th)
    z = RZ * (math.copysign(abs(s) ** 0.7, s) if s > 0 else s)
    return Vector((RX * math.cos(th), 0.0, z))
def frame_at(th, sign=1.0):
    p = wrist(th); t = (wrist(th + 1e-4) - wrist(th - 1e-4)).normalized()
    return p, t, Vector((t.z, 0.0, -t.x))
FL = PL + 2 * WALL                                       # carrier length
xe = FL / 2 - 0.0012                                     # strap ends tuck into the carrier ends
th_r = math.acos(xe / RX)                                # right end on the wrist (upper right)
z_fb = wrist(th_r).z
zc = z_fb + FH / 2 - BT * 0.2                            # carrier centre

# ── the pebble ───────────────────────────────────────────────────────────────
outline = stadium(PL, PW, n=40)
bm = bmesh.new()
bot = [bm.verts.new((x, y, -PT / 2)) for (x, y) in outline]
fb = bm.faces.new(bot[::-1])
ext = bmesh.ops.extrude_face_region(bm, geom=[fb])
for vv in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]: vv.co.z += PT
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
rim = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-9 and len(e.link_faces) == 2 and any(len(f.verts) > 8 for f in e.link_faces)]
bmesh.ops.bevel(bm, geom=rim, offset=0.0026, segments=10, profile=0.62, affect='EDGES')
me = bpy.data.meshes.new('Pebble'); bm.to_mesh(me); bm.free()
pebble = link(bpy.data.objects.new('Pebble', me))
for m_ in ((gloss_m, top_m) if ACCENT else (pebble_m, pebble_m)): pebble.data.materials.append(m_)
for p in pebble.data.polygons:
    p.use_smooth = len(p.vertices) < 8
    p.material_index = 1 if (len(p.vertices) > 8 and p.center.z > 0) else 0
pebble.location = (0, 0, zc); pebble.parent = root

# sensor face: glossy panel, two LEDs, four small windows on a diagonal
zb = zc - PT / 2 - 0.00002
face = flat_cap('SensorFace', offset_outline(stadium(PL - 0.0052, PW - 0.0052, 40), 0)[::-1], zb)
face.data.materials.append(glass_m); face.parent = root
for dx in (-0.0098, 0.0098):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.00062, depth=0.00008, location=(dx, 0, zb - 0.00005))
    o = bpy.context.active_object; o.data.materials.append(led_m); o.parent = root
for k, (dx, dy) in enumerate(((-0.0036, -0.0011), (-0.0012, -0.0004), (0.0012, 0.0004), (0.0036, 0.0011))):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(dx, dy, zb - 0.00004)); o = bpy.context.active_object
    o.scale = (0.0011, 0.0011, 0.00006); o.data.materials.append(window_m); o.parent = root
# status light on the left side, through the carrier's cutout
bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.00045, location=(-PL * 0.26, PW / 2 + WALL + 0.00005, zc + 0.0006))
o = bpy.context.active_object; o.scale = (2.0, 0.4, 0.7); o.data.materials.append(status_m); o.parent = root
# AIR_LIGHT="r,g,b,strength": the status light lit in a colour (the Health window shows state with it).
# In the head view the light is a slim bar so it reads at window size.
LIGHT = [float(v) for v in os.environ.get('AIR_LIGHT', '').split(',')] if os.environ.get('AIR_LIGHT') else None
if args.view == 'head': o.scale = (float(os.environ.get('AIR_LED_SX', '2.4')), 0.45, 0.8)
if LIGHT is not None:
    bs = status_m.node_tree.nodes['Principled BSDF']
    bs.inputs['Emission Color'].default_value = (LIGHT[0], LIGHT[1], LIGHT[2], 1); bs.inputs['Emission Strength'].default_value = LIGHT[3]
    bs.inputs['Base Color'].default_value = (LIGHT[0], LIGHT[1], LIGHT[2], 1)
    if LIGHT[3] > 0 and not os.environ.get('AIR_LED'):
        pl = bpy.data.lights.new('Glow', 'POINT'); pl.color = LIGHT[:3]; pl.energy = 0.0012 * LIGHT[3]; pl.shadow_soft_size = 0.002
        g = link(bpy.data.objects.new('Glow', pl)); g.location = (-PL * 0.26, PW / 2 + WALL + 0.0022, zc + 0.0008); g.parent = root
# AIR_LED="r,g,b,strength" (linear RGB): the status light as the real part is built, an LED behind
# the slot's frosted window. The window keeps its look; inside it a short emitter, brightest in the
# middle and fading to nothing well before the slot's ends, so the light reads as a small diffused
# LED, not a lit bar, and no lamp washes the case (health-biometrics F56).
LED = [float(v) for v in os.environ.get('AIR_LED', '').split(',')] if os.environ.get('AIR_LED') else None
if LED is not None and LED[3] > 0:
    nt = status_m.node_tree; nn, nl_ = nt.nodes, nt.links; bs = nn['Principled BSDF']
    tc = nn.new('ShaderNodeTexCoord'); sx = nn.new('ShaderNodeSeparateXYZ'); nl_.new(tc.outputs['Generated'], sx.inputs['Vector'])
    def falloff(src, half, soft):
        # 1 at the centre (0.5), 0 beyond 0.5 +- half, smooth in between
        d = nn.new('ShaderNodeMath'); d.operation = 'SUBTRACT'; d.inputs[1].default_value = 0.5; nl_.new(src, d.inputs[0])
        a = nn.new('ShaderNodeMath'); a.operation = 'ABSOLUTE'; nl_.new(d.outputs[0], a.inputs[0])
        m = nn.new('ShaderNodeMapRange'); m.interpolation_type = 'SMOOTHERSTEP'
        m.inputs['From Min'].default_value = half - soft; m.inputs['From Max'].default_value = half
        m.inputs['To Min'].default_value = 1.0; m.inputs['To Max'].default_value = 0.0
        nl_.new(a.outputs[0], m.inputs['Value']); return m.outputs['Result']
    along = falloff(sx.outputs['X'], float(os.environ.get('AIR_LED_LEN', '0.5')), float(os.environ.get('AIR_LED_SOFT', '0.35')))
    up = falloff(sx.outputs['Z'], 0.5, 0.30)
    mul = nn.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; nl_.new(along, mul.inputs[0]); nl_.new(up, mul.inputs[1])
    st = nn.new('ShaderNodeMath'); st.operation = 'MULTIPLY'; st.inputs[1].default_value = LED[3]; nl_.new(mul.outputs[0], st.inputs[0])
    bs.inputs['Emission Color'].default_value = (LED[0], LED[1], LED[2], 1)
    nl_.new(st.outputs[0], bs.inputs['Emission Strength'])

# ── the carrier ──────────────────────────────────────────────────────────────
mid = offset_outline(stadium(PL + 0.0003, PW + 0.0003, 40), WALL / 2)
carrier = sweep_closed2d('Carrier', mid, rounded_rect(WALL, FH, 0.0008, seg=5), zc)
carrier.data.materials.append(carrier_m); subsurf(carrier, 1); carrier.parent = root

# ── the strap ────────────────────────────────────────────────────────────────
def strap(name, samples, width_fn):
    """samples: list of (point, tangent, normal); profile rounded, UVs in metres."""
    verts, faces, uvs, length, prev, m = [], [], [], 0.0, None, 0
    for i, (p, t, n) in enumerate(samples):
        if prev is not None: length += (p - prev).length
        prev = p
        w = width_fn(i / (len(samples) - 1)); prof = rounded_rect(BT, w, BT * 0.48, seg=4); m = len(prof)
        for (a, b) in prof:
            verts.append(p + n * a + Vector((0, 1, 0)) * b); uvs.append((length, b))
    for i in range(len(samples) - 1):
        for j in range(m):
            a0 = i * m + j; a1 = i * m + (j + 1) % m; b0 = (i + 1) * m + j; b1 = (i + 1) * m + (j + 1) % m
            faces.append((a0, b0, b1, a1))
    faces.append(tuple(range(m))[::-1]); faces.append(tuple((len(samples) - 1) * m + j for j in range(m)))
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces)
    uvl = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices: uvl.data[li].uv = uvs[me.loops[li].vertex_index]
    finish(me)
    ob = link(bpy.data.objects.new(name, me)); ob.data.materials.append(strap_m); subsurf(ob, 1); ob.parent = root
    return ob

def lift(p):  # the strap rises to meet the carrier ends
    return p
th_l = math.pi - th_r
main = []
for i in range(601):
    th = th_r - (th_r - (th_l - 2 * math.pi)) * i / 600
    p, t, n = frame_at(th)
    main.append((p, -t, n))
strap('Strap', main, lambda t: BW)

# the free end: through the steel loop at the left end of the carrier, folded back over the strap
fold = []
x_loop = FL / 2 + 0.0019
th_lr = math.acos(x_loop / RX); th_ll = math.pi - th_lr
for i in range(161):
    th = th_ll + math.radians(60) * i / 160
    p, t, n = frame_at(th)
    off = BT * 1.08
    fold.append((p + n * off, t, n))
def tip(t):
    left = (1 - t) * math.radians(60) * RX
    r = BW * 0.5
    if left < r:
        x = 1 - left / r; return BW * max(0.22, math.sqrt(max(0.0, 1 - x * x)))
    return BW
strap('FreeEnd', fold, tip)

# polished steel loop the strap runs through (its opening faces along the strap)
bm = bmesh.new()
o_out = rounded_rect(BT * 2 + 0.0018, BW + 0.0016, 0.0011, seg=6)
o_in = rounded_rect(BT * 2 + 0.0004, BW + 0.0002, 0.0005, seg=6)
D = 0.0011
rings = [[bm.verts.new((z, a, b)) for (a, b) in [(y, x) for (x, y) in pts]] for (pts, z) in ((o_out, -D), (o_out, D), (o_in, D), (o_in, -D))]
for k in range(4):
    A, B = rings[k], rings[(k + 1) % 4]
    for i in range(len(A)): bm.faces.new((A[i], A[(i + 1) % len(A)], B[(i + 1) % len(B)], B[i]))
me = bpy.data.meshes.new('SteelLoop'); bm.to_mesh(me); bm.free(); finish(me)
for name, th in (('SteelLoopLeft', th_ll), ('SteelLoopRight', th_lr)):
    bp, bt, bn = frame_at(th)
    loop = link(bpy.data.objects.new(name, me)); loop.data.materials.append(steel_m)
    bvm = loop.modifiers.new('Bevel', 'BEVEL'); bvm.width = 0.0003; bvm.segments = 3
    rot = Matrix((bt, Vector((0, 1, 0)), bn)).transposed().to_4x4()
    loop.matrix_world = Matrix.Translation(bp + bn * (BT * (0.55 if th == th_ll else 0.1))) @ rot
    loop.parent = root

# ── light, ground, camera ────────────────────────────────────────────────────
world = bpy.data.worlds.new('Studio'); sc.world = world; world.use_nodes = True
wn, wl = world.node_tree.nodes, world.node_tree.links
env = wn.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(os.path.join(ASSETS, 'studio_small_09_2k.exr'))
wmap = wn.new('ShaderNodeMapping'); wtc = wn.new('ShaderNodeTexCoord'); wmap.inputs['Rotation'].default_value = (0, 0, math.radians(120))
wl.new(wtc.outputs['Generated'], wmap.inputs['Vector']); wl.new(wmap.outputs['Vector'], env.inputs['Vector'])
wl.new(env.outputs['Color'], wn['Background'].inputs['Color']); wn['Background'].inputs['Strength'].default_value = 0.16
def area(name, loc, size, energy, aim=(0, 0, 0.006)):
    ld = bpy.data.lights.new(name, 'AREA'); ld.shape = 'RECTANGLE'; ld.size = size; ld.size_y = size * 0.5; ld.energy = energy
    ob = link(bpy.data.objects.new(name, ld)); ob.location = loc
    ob.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
area('Softbox', (-0.22, -0.18, 0.28), 0.32, 4.2)
area('Rim', (0.12, 0.28, 0.16), 0.22, 3.6)
area('Kicker', (0.26, -0.06, 0.04), 0.14, 0.9)
# the side light: a long thin strip that draws a line of light along edges and the brushed top
ld = bpy.data.lights.new('Strip', 'AREA'); ld.shape = 'RECTANGLE'; ld.size = 0.5; ld.size_y = 0.025; ld.energy = 9.0 if ACCENT else 0.0
strip_ob = link(bpy.data.objects.new('Strip', ld)); strip_ob.location = (-0.30, 0.04, 0.07)
strip_ob.rotation_euler = (Vector((0, 0, 0.008)) - strip_ob.location).to_track_quat('-Z', 'X').to_euler()
bpy.ops.mesh.primitive_plane_add(size=0.8, location=(0, 0, -RZ - BT * 0.5 - 0.0001)); bpy.context.active_object.is_shadow_catcher = True

cd = bpy.data.cameras.new('Cam'); cd.lens = 100; cd.clip_start = 0.005
cd.dof.use_dof = True; cd.dof.aperture_fstop = 16.0
cam = link(bpy.data.objects.new('Cam', cd)); sc.camera = cam
aim = link(bpy.data.objects.new('Aim', None))
if args.view == 'macro':
    aim.location = (0, 0, zc); el, dist = math.radians(34), 0.125
elif args.view == 'head':
    aim.location = (0, 0, zc); el, dist = math.radians(36), 0.2
else:
    aim.location = (0, 0, 0.004); el, dist = math.radians(26), 0.31
cam.location = (0, -dist * math.cos(el), aim.location.z + dist * math.sin(el))
tcn = cam.constraints.new('TRACK_TO'); tcn.target = aim; tcn.track_axis = 'TRACK_NEGATIVE_Z'; tcn.up_axis = 'UP_Y'
focus = link(bpy.data.objects.new('Focus', None)); focus.location = (0, -0.004, zc if args.view == 'macro' else zc * 0.55)
cd.dof.focus_object = focus

# ── render ───────────────────────────────────────────────────────────────────
sc.render.engine = 'CYCLES'
try:
    cp = bpy.context.preferences.addons['cycles'].preferences
    for dev in ('OPTIX', 'CUDA'):
        try:
            cp.compute_device_type = dev; cp.get_devices()
            if any(d.type == dev for d in cp.devices):
                for d in cp.devices: d.use = d.type == dev
                sc.cycles.device = 'GPU'; break
        except Exception: pass
except Exception as e:
    print('GPU setup failed', e)
sc.cycles.samples = args.samples; sc.cycles.use_denoising = True
sc.render.film_transparent = True
# Khronos PBR Neutral: made for product renders, keeps brand colours true and saturated
sc.view_settings.view_transform = 'Khronos PBR Neutral'
sc.view_settings.exposure = float(os.environ.get('AIR_EXPOSURE', '-0.7'))
w, h = (int(v) for v in args.res.split('x'))
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
im = sc.render.image_settings
try:
    im.file_format = 'WEBP'; im.color_mode = 'RGBA'; im.quality = 88; ext = 'webp'
except Exception:
    im.file_format = 'PNG'; im.color_mode = 'RGBA'; ext = 'png'
if args.blend: bpy.ops.wm.save_as_mainfile(filepath=args.blend)
os.makedirs(args.out, exist_ok=True)
tag = args.band if args.view == 'hero' else f'{args.band}-{args.view}'
for f in range(args.frames):
    root.rotation_euler = (0, 0, math.radians(args.start + args.sweep * f / max(1, args.frames)))
    sc.render.filepath = os.path.join(args.out, f'{tag}-{f:02d}.{ext}')
    bpy.ops.render.render(write_still=True)
    print(f'RENDERED {sc.render.filepath}', flush=True)
