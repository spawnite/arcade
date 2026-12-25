"""Pieces of the free trucks for a new one: put it in src/views/car/model beside kit.py."""
from parts import *

def cut(bag, keep):
    """The triangles whose middle `keep` takes: a function of an (n, 3) array of middles."""
    out = Bag()
    for p, n, uv, a in zip(bag.p, bag.n, bag.uv, bag.a):
        m = keep(p.mean(1))
        if m.any(): out.p.append(p[m].copy()); out.n.append(n[m].copy()); out.uv.append(uv[m].copy()); out.a.append(a[m].copy())
    return out
def drop_rig(bag, *rigs):
    """Without the parts of these rigs, such as 10, today's luggage."""
    out = Bag()
    for p, n, uv, a in zip(bag.p, bag.n, bag.uv, bag.a):
        m = ~np.isin(np.round(a[:, 0, 6] * 255).astype(int), rigs)
        if m.any(): out.p.append(p[m]); out.n.append(n[m]); out.uv.append(uv[m]); out.a.append(a[m])
    return out
def front(module, z=-.62):
    """The hood, lamps, bumper, arches and front wells of a free truck (import wagon; front(wagon)), and where its driver's neck is."""
    meshes, extra = module.build(); return {k: cut(b, lambda c: c[:, 2] < z) for k, b in meshes.items()}, extra
