"""Splash art for KRNL0 0.21 (docs/releases/RELEASING.md, "Splash art"): the statistics bars,
the colour fan, the notebook and the pencil, vibrant on a dark ground (the visuals and
statistics release).

Needs the website's studio scripts next to this file: copy `studio.py` and `objects.py`
from the krnl0-preview folder, point `studio.py`'s bpy path at its `renderer` folder and
set `OUT` (where `render()` writes) to a folder of your own. Python 3.11 with bpy 4.5.
Run:  W=880 H=880 LENS=54 FX=-1.0 FY=-1.05 NX=-1.3 NY=1.15 PX=1.3 PY=-1.25 GLS=0.3 GLX=0 GLY=0 GLOW=2c2938 NAME=0.21 python -I splash-art.py 128
Then save the result as src/renderer/assets/splash/0.21.webp (webp, quality ~86).
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio
from studio import *
import objects as O
from objects import slab, axisY, turn

s.cycles.samples = int(sys.argv[1]) if len(sys.argv) > 1 else 64
s.render.film_transparent = False
s.render.resolution_x = int(os.environ.get('W', 880))
s.render.resolution_y = int(os.environ.get('H', 880))
ground = mat('ground', os.environ.get('GROUND', '1c1c24'), 0, .8)
op.mesh.primitive_plane_add(size=40, location=(0, 0, -2.0))
b.context.object.data.materials.append(ground)
s.world.color = (.05, .05, .06)
E = lambda k, d: float(os.environ.get(k, d))
# A soft pool of light in the ground behind the objects (owner: the light must show).
# Painted into the ground itself, so the objects keep their own colours.
nt = ground.node_tree; N = nt.nodes
tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); gr = N.new('ShaderNodeTexGradient'); gr.gradient_type = 'SPHERICAL'
mp.inputs['Location'].default_value = (E('GLX', .02), E('GLY', .015), 0)
mp.inputs['Scale'].default_value = (E('GLS', 9.0),) * 3
ramp = N.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].color = [(v / 255) ** 2.2 for v in bytes.fromhex('0d0d11')] + [1]
ramp.color_ramp.elements[1].color = [(v / 255) ** 2.2 for v in bytes.fromhex(os.environ.get('GLOW', '4a4170'))] + [1]
ramp.color_ramp.interpolation = 'EASE'
nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], gr.inputs['Vector'])
nt.links.new(gr.outputs['Fac'], ramp.inputs['Fac'])
nt.links.new(ramp.outputs['Color'], N.get('Principled BSDF').inputs['Base Color'])


def keep(rot, loc, scale):
    g = studio.group
    g.rotation_euler = tuple(map(rad, rot)); g.location = loc; g.scale = (scale,) * 3

# Analytics bars (the statistics update).
start()
for i, (h, m) in enumerate([(.79, purple), (1.281, O.turq), (1.019, orange), (1.955, green)]):
    x = (i - 1.5) * .564
    box((x, -.923 + h / 2, 0), (.46, h, .678), m, .102)
    box((x, -.93, 0), (.46, .129, .678), O.graphite, .055)
    box((x, -.881, 0), (.462, .046, .68), chrome, .02)
keep((23, 26, -8), (.55, .45, 0), 1.05)

# Colour fan (the new colours).
start()
for i, m in enumerate([O.pink, orange, O.yellow, O.turq, O.blue, purple, green]):
    a = rad(6 - i * 17)
    def fan(t): return (-.691 - t * sin(a), -.714 + t * cos(a))
    x, y = fan(.765)
    slab(x, y, -.294 + i * .089, .54, 2.067, .083, .086, m, .018, a)
    x, y = fan(1.491)
    slab(x, y, -.25 + i * .089, .456, .509, .019, .052, ice, .007, a)
    label(str(i + 1).zfill(2), (x, y, -.236 + i * .089), .173, ink).rotation_euler.z = a
cyl(-.691, -.714, 0, .137, .712, chrome, .03)
cyl(-.691, -.714, .346, .083, .035, dial, .012)
keep((-18, 20, -6), (E('FX', -.75), E('FY', -.45), .5), .72)

# Notebook.
start()
slab(0, 0, -.222, 1.63, 2.12, .11, .14, O.plum, .044)
for i in range(10): slab(.016, 0, -.148 + i * .032, 1.51, 2.035, .035, .105, snow, .009)
slab(0, 0, .211, 1.63, 2.12, .121, .136, purple, .052)
box((-.759, 0, .0), (.169, 2.071, .512), purple, .079)
slab(.498, 0, .283, .143, 2.11, .048, .045, O.plum, .02)
box((.498, 1.047, 0), (.143, .046, .576), O.plum, .02)
box((.498, -1.047, 0), (.143, .046, .576), O.plum, .02)
slab(-.144, .447, .277, .878, .47, .022, .052, snow, .008)
label('NOTES', (-.144, .472, .292), .214, ink)
box((-.144, .323, .293), (.673, .017, .007), ink)
slab(.21, -1.073, .04, .144, .461, .044, .026, orange, .016)
keep((-15, -29, 14), (E('NX', -1.2), E('NY', .75), -.3), .74)

# Pencil.
start()
wood = mat('cedar', 'efc98d', .01, .43)
axisY(.02, .224, 1.86, O.yellow, bev=.016)
axisY(.924, .239, .36, chrome, bev=.021)
for y in [.768, .834, .869, 1.028, 1.066]: ring((0, y, 0), .237, .012, alu, (pi / 2, 0, 0))
axisY(1.194, .216, .233, O.pink, bev=.065)
turn([(.052, -1.414), (.224, -.919), (.224, -.875)], wood)
turn([(.001, -1.566), (.026, -1.537), (.076, -1.345)], ink)
for y in [-.715, -.656]: ring((0, y, 0), .223, .012, ink, (pi / 2, 0, 0))
label('KRNL0', (0, .352, .224), .133, ink, spacing=1.2).rotation_euler.z = pi / 2
keep((8, 5, -45 + E('PR', 0)), (E('PX', 1.2), E('PY', -1.1), .7), .62)

cam.data.lens = E('LENS', 48)
s.render.filepath = studio.OUT + os.environ.get('NAME', 'splash2') + '.webp'
op.render.render(write_still=True)
print('wrote', s.render.filepath)
